/**
 * /api/kit/generate — one line in, launch kit out.
 *
 *   POST { idea }                         → { brief, landing, thread }
 *   POST { block: 'landing', brief }      → { landing }
 *   POST { block: 'thread', brief }       → { thread }
 *   errors: { error: 'invalid-json' | 'idea-length' | 'brief-invalid'
 *             | 'missing-key' | 'rate-limit-unavailable' | 'rate-limited'
 *             | 'llm-failed' | 'llm-bad-json' | 'shape-invalid' }
 *
 * Free, no wallet needed, limited to 10 calls per IP per hour (Redis).
 * Regenerating one block counts as one call.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { countStep } from '@/lib/funnel'
import { clientIp, hitRateLimit } from '@/lib/rate-limit'
import { cleanBrief, cleanLanding, cleanThread } from '@/lib/ai/claims'
import { generateJson } from '@/lib/ai/generate-json'
import {
  KIT_VOICE,
  buildKitBriefPrompt,
  normaliseKitBrief,
  projectFromBrief,
  type KitBrief,
} from '@/lib/ai/kit-prompt'
import { buildLandingPrompt } from '@/lib/ai/landing-prompt'
import { buildThreadPrompt } from '@/lib/ai/thread-prompt'
import { normaliseLanding } from '@/lib/ai/normalise-landing'
import { normaliseThread } from '@/lib/ai/normalise-thread'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const LIMIT_PER_HOUR = 10
const HOUR_MS = 60 * 60 * 1000

interface Body {
  idea?: unknown
  block?: unknown
  brief?: unknown
}

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status })
}

/** Counted, so a broken generator shows up in the funnel report. */
async function kitFailed(error: string) {
  await countStep('kitfail')
  return bad(error, 502)
}

const landingFor = (brief: KitBrief) =>
  generateJson(buildLandingPrompt(projectFromBrief(brief), KIT_VOICE), (raw) => {
    const landing = normaliseLanding(raw, '')
    return landing && cleanLanding(landing, brief)
  })

const threadFor = (brief: KitBrief) =>
  generateJson(buildThreadPrompt(projectFromBrief(brief), KIT_VOICE), (raw) => {
    const thread = normaliseThread(raw)
    return thread && cleanThread(thread, brief)
  })

export async function POST(req: NextRequest) {
  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return bad('invalid-json')
  }

  const block = body.block === 'landing' || body.block === 'thread' ? body.block : 'all'
  let idea = ''
  let givenBrief: KitBrief | null = null
  if (block === 'all') {
    idea = typeof body.idea === 'string' ? body.idea.trim() : ''
    if (idea.length < 3 || idea.length > 280) return bad('idea-length')
  } else {
    givenBrief = normaliseKitBrief(body.brief)
    if (!givenBrief) return bad('brief-invalid')
  }

  if (!process.env.GROQ_API_KEY) return bad('missing-key', 503)

  if (isRedisConfigured()) {
    let limit
    try {
      limit = await hitRateLimit(getRedis(), `kit:${clientIp(req)}`, LIMIT_PER_HOUR, HOUR_MS)
    } catch (e) {
      // Redis is down: refuse rather than serve unlimited calls, with a code the UI can show.
      console.error('[kit/generate] rate limit failed:', e)
      return bad('rate-limit-unavailable', 503)
    }
    if (!limit.ok) return bad('rate-limited', 429, { retryInMs: limit.retryInMs })
  } else if (process.env.NODE_ENV === 'production') {
    // Never serve unlimited free LLM calls in production.
    return bad('rate-limit-unavailable', 503)
  }

  if (block === 'landing') {
    const landing = await landingFor(givenBrief!)
    return landing.ok ? NextResponse.json({ landing: landing.value }) : bad(landing.error, 502)
  }
  if (block === 'thread') {
    const thread = await threadFor(givenBrief!)
    return thread.ok ? NextResponse.json({ thread: thread.value }) : bad(thread.error, 502)
  }

  const brief = await generateJson(
    buildKitBriefPrompt(idea),
    (raw) => {
      const b = normaliseKitBrief(raw)
      return b && cleanBrief(b)
    },
    600,
  )
  if (!brief.ok) return kitFailed(brief.error)

  const [landing, thread] = await Promise.all([landingFor(brief.value), threadFor(brief.value)])
  if (!landing.ok) return kitFailed(landing.error)
  if (!thread.ok) return kitFailed(thread.error)

  await countStep('kit')
  return NextResponse.json({ brief: brief.value, landing: landing.value, thread: thread.value })
}
