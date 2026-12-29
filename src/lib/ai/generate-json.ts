/**
 * Asks for a JSON answer and returns it normalised, or an error code the
 * route can send.
 *
 * Every Groq model has its own small limit (the main one writes about 1,000
 * tokens a minute, and a kit needs more), so one model cannot carry the site.
 * Models are asked in turn: a refusal, a timeout or an unusable answer moves
 * on to the next one at once. Cloudflare's model is last and shares no limit
 * with Groq.
 */

import { createGroq } from '@ai-sdk/groq'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { generateText } from 'ai'
import { parseModelJson } from './parse-json'

const groq = createGroq({ apiKey: process.env.GROQ_API_KEY ?? '' })

const GROQ_TIMEOUT_MS = 9_000
const CLOUDFLARE_TIMEOUT_MS = 25_000
/** Reasoning models spend part of the limit thinking; without room the answer comes back cut or empty. */
const THINKING_TOKENS = 800
const CLOUDFLARE_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct'

const RETRY_NOTE =
  'A previous answer was not usable. Output ONLY the JSON object described above, starting with { and ending with }. No prose. No code fence.'

export type GenerateJsonResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: 'llm-failed' | 'llm-bad-json' | 'shape-invalid' }

/** One model: takes a prompt, returns its text. Throws when it refuses or times out. */
export interface Model {
  name: string
  ask: (prompt: string, maxOutputTokens: number) => Promise<string>
}

function groqModel(id: string, reasoning = false): Model {
  return {
    name: id,
    ask: async (prompt, maxOutputTokens) => {
      const { text } = await generateText({
        model: groq(id),
        prompt,
        temperature: 0.85,
        maxOutputTokens: maxOutputTokens + (reasoning ? THINKING_TOKENS : 0),
        // A model over its limit stays over it for a minute: the next model is the retry.
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
        ...(reasoning ? { providerOptions: { groq: { reasoningEffort: 'low' } } } : {}),
      })
      return text
    },
  }
}

interface TextAi {
  run(model: string, input: Record<string, unknown>): Promise<{ response?: unknown }>
}

const cloudflareModel: Model = {
  name: CLOUDFLARE_MODEL,
  ask: async (prompt, maxOutputTokens) => {
    const { env } = await getCloudflareContext({ async: true })
    const ai = (env as unknown as { AI?: TextAi }).AI
    if (!ai) throw new Error('no AI binding')
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const out = await Promise.race([
        ai.run(CLOUDFLARE_MODEL, {
          messages: [{ role: 'user', content: prompt }],
          max_tokens: maxOutputTokens,
          temperature: 0.85,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), CLOUDFLARE_TIMEOUT_MS)
        }),
      ])
      // The binding hands back an object when the answer is already JSON.
      return typeof out.response === 'string' ? out.response : JSON.stringify(out.response ?? '')
    } finally {
      clearTimeout(timer)
    }
  },
}

const MODELS: Model[] = [
  groqModel('qwen/qwen3.8-27b'),
  groqModel('openai/gpt-oss-120b', true),
  groqModel('openai/gpt-oss-20b', true),
  cloudflareModel,
]

export async function generateJson<T>(
  prompt: string,
  normalise: (input: unknown) => T | null,
  maxOutputTokens = 1400,
  models: Model[] = MODELS,
): Promise<GenerateJsonResult<T>> {
  let error: 'llm-failed' | 'llm-bad-json' | 'shape-invalid' = 'llm-failed'
  for (const model of models) {
    let text: string
    try {
      text = await model.ask(error === 'llm-failed' ? prompt : `${prompt}\n\n${RETRY_NOTE}`, maxOutputTokens)
    } catch (e) {
      console.warn(`[generate-json] ${model.name} failed:`, e instanceof Error ? e.message : e)
      continue
    }
    const parsed = parseModelJson(text)
    const value = parsed === null ? null : normalise(parsed)
    if (value !== null) return { ok: true, value }
    error = parsed === null ? 'llm-bad-json' : 'shape-invalid'
    console.warn(`[generate-json] ${model.name}: ${error}, ${text.length} characters`)
  }
  return { ok: false, error }
}
