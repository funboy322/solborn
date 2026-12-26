/**
 * Coin pictures drawn by Workers AI. Shared by the browser and the server:
 * ids, URLs and the prompt. Storage and the model call live in
 * coin-image-store.ts (server only).
 */

/** Pictures one visitor may draw per hour. */
export const IMAGE_LIMIT_PER_HOUR = 6

/** Largest upload the server keeps, after the browser re-encodes it. */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024

/** Side of the square JPEG the browser makes from an uploaded file. */
export const UPLOAD_SIDE = 1024

/** 24 lower-case hex characters, made by newImageId. */
const IMAGE_ID_RE = /^[a-f0-9]{24}$/

export function isImageId(v: unknown): v is string {
  return typeof v === 'string' && IMAGE_ID_RE.test(v)
}

export function newImageId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The picture's type from its first bytes. Ours are JPEG; pictures copied from pump.fun may be PNG or WebP. Null for anything else. */
export function imageMime(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  const text = (from: number) => String.fromCharCode(...b.subarray(from, from + 4))
  return b.length > 12 && text(0) === 'RIFF' && text(8) === 'WEBP' ? 'image/webp' : null
}

/** Path the picture is served at. Absolute on the canonical host when `absolute` is set. */
export function coinImagePath(id: string, absolute = false): string {
  return `${absolute ? 'https://solborn.xyz' : ''}/api/coin-image/${id}`
}

function clean(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.replace(/[\r\n]+/g, ' ').replace(/[<>"]/g, '').trim().slice(0, max)
}

export interface CoinImageSubject {
  name: string
  /** The creator's own sentence. It names the character more plainly than the lore does. */
  idea?: string
  tagline?: string
  lore?: string
}

/**
 * The model prompt. The ticker is left out on purpose: the model would try to
 * letter it and get it wrong. One house style, so pictures from SolBorn look
 * like a set.
 */
export function coinImagePrompt(subject: CoinImageSubject): string {
  const name = clean(subject.name, 40) || 'a new coin'
  const idea = clean(subject.idea, 280)
  const about = [clean(subject.tagline, 120), clean(subject.lore, 300)].filter(Boolean).join(' ')
  return [
    `Mascot character for a memecoin called ${name}.`,
    idea && `The character: ${idea}.`,
    about && `What it is about: ${about}`,
    'Glossy 3D vinyl toy figure, bright saturated colors, soft studio light.',
    'One character, full body, centered, on a plain solid background in one bold color.',
    'No text, no letters, no numbers, no logos, no coins, no crypto symbols.',
  ]
    .filter(Boolean)
    .join(' ')
}
