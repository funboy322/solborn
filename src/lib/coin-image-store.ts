/**
 * Server side of coin pictures: draws one with Workers AI and keeps the JPEG
 * in the COIN_IMAGES KV namespace. Both bindings are declared in
 * wrangler.jsonc. Outside Cloudflare (plain `next dev` without the bindings)
 * imageBackend() returns null and the routes answer image-unavailable.
 */

import { getCloudflareContext } from '@opennextjs/cloudflare'

const MODEL = '@cf/black-forest-labs/flux-1-schnell'
const GUARD_MODEL = '@cf/meta/llama-guard-3-8b'
const STEPS = 6

interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<{ image?: string; response?: unknown }>
}

interface KvBinding {
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { metadata?: unknown }): Promise<void>
}

export interface ImageBackend {
  ai: AiBinding
  kv: KvBinding
}

export async function imageBackend(): Promise<ImageBackend | null> {
  try {
    const { env } = await getCloudflareContext({ async: true })
    const e = env as unknown as { AI?: AiBinding; COIN_IMAGES?: KvBinding }
    return e.AI && e.COIN_IMAGES ? { ai: e.AI, kv: e.COIN_IMAGES } : null
  } catch {
    return null
  }
}

const key = (id: string) => `img:${id}`

/**
 * True when Llama Guard calls the prompt safe. Throws when the guard does not
 * answer, so the route refuses rather than draws unchecked.
 */
export async function promptIsSafe(backend: ImageBackend, prompt: string): Promise<boolean> {
  const out = await backend.ai.run(GUARD_MODEL, { messages: [{ role: 'user', content: prompt }] })
  const verdict = typeof out?.response === 'string' ? out.response.trim().toLowerCase() : ''
  if (!verdict) throw new Error('guard-empty')
  return verdict.startsWith('safe')
}

/** JPEG bytes from the model. Throws when the model fails or returns nothing. */
export async function drawCoinImage(backend: ImageBackend, prompt: string): Promise<Uint8Array> {
  const out = await backend.ai.run(MODEL, { prompt, steps: STEPS })
  if (!out?.image) throw new Error('empty-image')
  const binary = atob(out.image)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function saveCoinImage(backend: ImageBackend, id: string, bytes: Uint8Array): Promise<void> {
  await backend.kv.put(key(id), bytes, { metadata: { createdAt: Date.now() } })
}

export async function loadCoinImage(backend: ImageBackend, id: string): Promise<ArrayBuffer | null> {
  return backend.kv.get(key(id), 'arrayBuffer')
}
