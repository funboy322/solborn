/**
 * Calls Groq for a JSON answer: primary model, then the fallback model if the
 * primary throws, then one retry with a stricter reminder if the answer is not
 * JSON. Returns the normalised value, or an error code the route can send.
 */

import { createGroq } from '@ai-sdk/groq'
import { generateText } from 'ai'
import { parseModelJson } from './parse-json'

const groq = createGroq({ apiKey: process.env.GROQ_API_KEY ?? '' })

// Non-reasoning model that answers inside the function time budget.
const PRIMARY_MODEL = 'qwen/qwen3.8-27b'
const FALLBACK_MODEL = 'openai/gpt-oss-20b'

// Up to four attempts (primary, fallback, retry primary, retry fallback) must
// fit inside the kit route's 60 s budget.
const ATTEMPT_TIMEOUT_MS = 7_000

const RETRY_NOTE =
  'Your previous answer was not valid JSON. Output ONLY a JSON object starting with { and ending with }. No prose. No code fence.'

export type GenerateJsonResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: 'llm-failed' | 'llm-bad-json' | 'shape-invalid' }

async function ask(prompt: string, maxOutputTokens: number): Promise<string> {
  try {
    const { text } = await generateText({
      model: groq(PRIMARY_MODEL),
      prompt,
      temperature: 0.85,
      maxOutputTokens,
      abortSignal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    })
    return text
  } catch (e) {
    console.warn('[generate-json] primary failed:', e instanceof Error ? e.message : e)
    const { text } = await generateText({
      model: groq(FALLBACK_MODEL),
      prompt,
      temperature: 0.85,
      maxOutputTokens,
      abortSignal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    })
    return text
  }
}

export async function generateJson<T>(
  prompt: string,
  normalise: (input: unknown) => T | null,
  maxOutputTokens = 1400,
): Promise<GenerateJsonResult<T>> {
  let parsed: unknown
  try {
    parsed = parseModelJson(await ask(prompt, maxOutputTokens))
  } catch (e) {
    console.error('[generate-json] llm failed:', e instanceof Error ? e.message : e)
    return { ok: false, error: 'llm-failed' }
  }
  if (parsed === null) {
    try {
      parsed = parseModelJson(await ask(`${prompt}\n\n${RETRY_NOTE}`, maxOutputTokens))
    } catch (e) {
      console.error('[generate-json] retry failed:', e instanceof Error ? e.message : e)
      return { ok: false, error: 'llm-bad-json' }
    }
  }
  if (parsed === null) return { ok: false, error: 'llm-bad-json' }
  const value = normalise(parsed)
  return value === null ? { ok: false, error: 'shape-invalid' } : { ok: true, value }
}
