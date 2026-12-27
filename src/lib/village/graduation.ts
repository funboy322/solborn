/**
 * Graduation party: when a coin of the village fills its curve and moves to
 * PumpSwap, its house celebrates for a day. A guest who comes with their pet
 * gets a graduation cap, which no shop sells. Pure.
 */

export const PARTY_MS = 24 * 60 * 60 * 1000
export const PARTY_ACORNS = 3
export const PARTY_HAT = 'grad'
/** Neighbours' pets drawn at the party. */
export const PARTY_GUESTS = 6

/** True for a day after the graduation. `at` is when the village saw it. */
export function isParty(at: unknown, now: number): boolean {
  const t = Number(at)
  return Number.isFinite(t) && t > 0 && t <= now && now - t < PARTY_MS
}

export function partyLine(ticker: string): string {
  return `Graduation party: $${ticker} filled its curve and moved to PumpSwap. Come with your pet and it goes home in a graduation cap.`
}

export function partyPost(ticker: string): string {
  return `$${ticker} graduated to PumpSwap. its pet got the crown and the whole village came to the party`
}

/** Which neighbours come: hatched pets first, then eggs (someone carried them). */
export function partyGuests<T extends { slug: string; stage: number }>(coins: readonly T[], host: string): T[] {
  return coins
    .filter((c) => c.slug !== host)
    .sort((a, b) => Number(b.stage > 0) - Number(a.stage > 0))
    .slice(0, PARTY_GUESTS)
}
