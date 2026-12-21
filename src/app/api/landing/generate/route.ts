/**
 * /api/landing/generate — "generate landing page" endpoint.
 *
 *   POST { agentId, projectId, agent, project, walletAddress? }
 *   →    LandingContent JSON on success
 *   →    { error: 'rate-limited' | 'llm-failed' | 'llm-bad-json'
 *                | 'shape-invalid' | 'missing-key' | ... }
 *
 * Free mode (v2): no on-chain payment required, no tx verification.
 * Abuse is limited only by a simple per-agent rate limit (1 generation
 * per 60 seconds). When we add paid generations back, the route will
 * accept an optional txSignature and re-introduce the on-chain checks.
 *
 * Flow:
 *   1. Validate body.
 *   2. Per-agent rate limit (in-memory Map, 60s cooldown).
 *   3. Call Groq llama-3.3-70b. One retry on JSON parse failure with a
 *      stricter reminder. After two failed parses → 502.
 *   4. Shape-validate (exactly 4 features / 4 steps / 4 FAQ; if model
 *      returned 3 or 5, slice/pad rather than throwing the request away).
 *   5. Stamp generatedAt + an empty txSignature, return.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createGroq } from '@ai-sdk/groq'
import { generateText } from 'ai'
import { buildLandingPrompt } from '@/lib/ai/landing-prompt'
import { normaliseLanding } from '@/lib/ai/normalise-landing'
import type {
  ForgeAgent,
  GeneratedProject,
} from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const groq = createGroq({ apiKey: process.env.GROQ_API_KEY ?? '' })
// Qwen 3.8-27b is non-reasoning and returns the JSON in one shot within
// our 30s Vercel Function budget. gpt-oss-120b technically writes better
// prose but its reasoning-first behaviour burns through the whole timeout
// before emitting content, and landing/generate has no place to stream.
const PRIMARY_MODEL = 'qwen/qwen3.8-27b'
const FALLBACK_MODEL = 'openai/gpt-oss-20b'

// ── in-memory per-agent rate limit (cooldown 60s) ──────────────────────────
const COOLDOWN_MS = 60_000
const lastGenerateAt = new Map<string, number>()
function checkAndStampRateLimit(agentId: string): { ok: true } | { ok: false; retryInMs: number } {
  const now = Date.now()
  const previous = lastGenerateAt.get(agentId)
  if (previous && now - previous < COOLDOWN_MS) {
    return { ok: false, retryInMs: COOLDOWN_MS - (now - previous) }
  }
  lastGenerateAt.set(agentId, now)
  // Lightweight pruning so the map doesn't grow forever.
  if (lastGenerateAt.size > 5000) {
    const cutoff = now - COOLDOWN_MS
    for (const [k, t] of lastGenerateAt) {
      if (t < cutoff) lastGenerateAt.delete(k)
    }
  }
  return { ok: true }
}

interface Body {
  agentId: string
  projectId: string
  agent: ForgeAgent
  project: GeneratedProject
  walletAddress?: string | null
}

function badRequest(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status })
}

export async function POST(req: NextRequest) {
  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return badRequest('invalid-json')
  }

  const { agentId, projectId, agent, project } = body
  if (!agentId || !projectId) return badRequest('missing-fields')
  if (!agent || !project) return badRequest('missing-context')

  if (!process.env.GROQ_API_KEY) {
    return badRequest('missing-key', 503)
  }

  // ── Rate limit (per agent, 60s cooldown) ─────────────────────────────────
  const limit = checkAndStampRateLimit(agentId)
  if (!limit.ok) {
    return badRequest('rate-limited', 429, { retryInMs: limit.retryInMs })
  }

  // ── LLM call ─────────────────────────────────────────────────────────────
  const prompt = buildLandingPrompt(project, agent)

  async function runOnce(extra = ''): Promise<string> {
    const { text } = await generateText({
      model: groq(PRIMARY_MODEL),
      prompt: extra ? `${prompt}\n\n${extra}` : prompt,
      temperature: 0.85,
      maxOutputTokens: 1400,
    })
    return text
  }

  let raw: string
  try {
    raw = await runOnce()
  } catch (e) {
    console.error('[landing/generate] llm failed', e instanceof Error ? e.message : e)
    return badRequest('llm-failed', 502)
  }

  // Strip a code fence if the model wrapped the JSON despite instructions.
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim()

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(stripped)
  } catch {
    // One retry with stricter reminder.
    try {
      const retryRaw = await runOnce(
        'Your previous answer was not valid JSON. Output ONLY a JSON object starting with { and ending with }. No prose. No code fence.'
      )
      const retryStripped = retryRaw
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/, '')
        .trim()
      parsedJson = JSON.parse(retryStripped)
    } catch {
      return badRequest('llm-bad-json', 502)
    }
  }

  // Free mode: no tx signature, use an empty marker so the type stays happy.
  const landing = normaliseLanding(parsedJson, '')
  if (!landing) {
    return badRequest('shape-invalid', 502)
  }

  return NextResponse.json(landing)
}
