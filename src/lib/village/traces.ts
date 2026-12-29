/**
 * Traces of guests at a house, the parts the browser needs too.
 * The Redis side is in ./guests (server only).
 */

/** At most this many flowers lie at a door; the rest are counted, not drawn. */
export const FLOWERS_DRAWN = 7

export interface Traces {
  guests: number
  flowers: number
}

export const NO_TRACES: Traces = { guests: 0, flowers: 0 }

/** Read a Redis hash of counts into slug → number, dropping junk. */
export function countsOf(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [slug, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) out[slug] = Math.floor(n)
  }
  return out
}

/** The colour of the n-th flower at a house: the same for everyone, every visit. */
export function flowerColor(slug: string, n: number, palette: readonly string[]): string {
  let h = 2166136261
  for (const ch of `${slug}#${n}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return palette[(h >>> 0) % palette.length]
}

/** "3 guests today · 2 flowers", or a quiet line when nobody came yet. */
export function tracesLine(t: Traces): string {
  if (t.guests === 0) return 'No guests yet today.'
  const guests = `${t.guests} ${t.guests === 1 ? 'guest' : 'guests'} today`
  return t.flowers === 0 ? guests : `${guests} · ${t.flowers} ${t.flowers === 1 ? 'flower' : 'flowers'}`
}
