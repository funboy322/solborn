/**
 * Server side of coin pictures: draws one with Workers AI and keeps the JPEG
 * in the COIN_IMAGES KV namespace. Both bindings are declared in
 * wrangler.jsonc. Outside Cloudflare (plain `next dev` without the bindings)
 * imageBackend() returns null and the routes answer image-unavailable.
 */

import { getCloudflareContext } from '@opennextjs/cloudflare'
import { imageMime } from '@/lib/coin-image'

const MODEL = '@cf/black-forest-labs/flux-1-schnell'
const GUARD_MODEL = '@cf/meta/llama-guard-3-8b'
/** Sees pictures; checks uploads before they are kept. */
const VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct'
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

const UPLOAD_CHECK = [
  'You check pictures that people upload as the logo of a memecoin.',
  'Answer with exactly one word: SAFE or UNSAFE.',
  'UNSAFE means the picture shows any of: nudity or sexual content;',
  'anyone who looks under 18 in a sexual or suggestive way; graphic gore or real injuries;',
  'hate symbols such as a swastika, or hateful slogans against a group of people.',
  'Cartoons, memes, animals, crude jokes, logos and text are SAFE unless they show one of those.',
].join(' ')

/**
 * True when the vision model calls a picture safe. Throws when it does
 * not answer, so the route refuses rather than keeps an unchecked picture.
 */
export async function uploadIsSafe(backend: ImageBackend, picture: Uint8Array): Promise<boolean> {
  let binary = ''
  for (let i = 0; i < picture.length; i += 0x8000) binary += String.fromCharCode(...picture.subarray(i, i + 0x8000))
  const out = await backend.ai.run(VISION_MODEL, {
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: UPLOAD_CHECK },
          { type: 'image_url', image_url: { url: `data:${imageMime(picture) ?? 'image/jpeg'};base64,${btoa(binary)}` } },
        ],
      },
    ],
    max_tokens: 5,
    temperature: 0,
  })
  const verdict = typeof out?.response === 'string' ? out.response.trim().toLowerCase() : ''
  if (!verdict) throw new Error('vision-empty')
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

export async function saveCoinImage(
  backend: ImageBackend,
  id: string,
  bytes: Uint8Array,
  source: 'drawn' | 'upload' | 'pump.fun' = 'drawn',
): Promise<void> {
  await backend.kv.put(key(id), bytes, { metadata: { createdAt: Date.now(), source } })
}

export async function loadCoinImage(backend: ImageBackend, id: string): Promise<ArrayBuffer | null> {
  return backend.kv.get(key(id), 'arrayBuffer')
}
