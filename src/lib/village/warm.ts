/**
 * House-warming: a coin that just moved into the village is new for a day.
 * Its first guests with a pet get an acorn on top of the daily cap. Pure.
 */

export const WARM_MS = 24 * 60 * 60 * 1000
export const WARM_ACORNS = 1

/** True while the house is in its first day. `born` is when it moved in. */
export function isWarm(born: unknown, now: number): boolean {
  const at = Number(born)
  return Number.isFinite(at) && at > 0 && at <= now && now - at < WARM_MS
}

export function warmLine(ticker: string): string {
  return `House-warming: $${ticker} moved in today. Come by with your pet for a bonus acorn.`
}
