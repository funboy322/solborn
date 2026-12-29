/**
 * What a coin's pet looks like and says, from live coin data. Pure.
 *
 * Stage follows the bonding curve; mood and the "Fed" hearts follow the time
 * since the mint last showed up in a transaction (a trade, almost always);
 * "Joy" hearts follow how many times visitors petted it today.
 */

import type { CoinStats } from '@/lib/coin-stats'
import type { PetMood, PetStage } from './sprite'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

export function petStage(live: boolean, stats: CoinStats | null): PetStage {
  if (!live) return 0
  if (!stats) return 1
  if (stats.graduated) return 5
  const p = stats.progressPct
  if (p < 25) return 1
  if (p < 50) return 2
  if (p < 75) return 3
  return 4
}

const STAGE_NAMES: Record<PetStage, string> = {
  0: 'Egg',
  1: 'Hatchling',
  2: 'Kid',
  3: 'Teen',
  4: 'Grown',
  5: 'Graduated',
}

export function stageLabel(stage: PetStage, stats: CoinStats | null): string {
  if (stage === 0) return 'Egg · not launched yet'
  if (stage === 5) return 'Graduated to PumpSwap'
  if (!stats) return STAGE_NAMES[stage]
  return `${STAGE_NAMES[stage]} · ${Math.floor(stats.progressPct)}% of the curve sold`
}

/** null idle = we couldn't read the last trade. */
export function petMood(stage: PetStage, idleMs: number | null): PetMood {
  if (stage === 0 || idleMs === null) return 'calm'
  if (idleMs < 30 * MIN) return 'happy'
  if (idleMs < 6 * HOUR) return 'calm'
  if (idleMs < DAY) return 'hungry'
  return 'asleep'
}

/** 0-4 hearts for how recently it traded. */
export function fedHearts(stage: PetStage, idleMs: number | null): number {
  if (stage === 0 || idleMs === null) return 0
  if (idleMs < 30 * MIN) return 4
  if (idleMs < 2 * HOUR) return 3
  if (idleMs < 6 * HOUR) return 2
  if (idleMs < DAY) return 1
  return 0
}

/** 0-4 hearts for how many different people petted it today. One person can't fill them alone. */
export function joyHearts(fans: number): number {
  if (fans >= 50) return 4
  if (fans >= 20) return 3
  if (fans >= 5) return 2
  if (fans >= 1) return 1
  return 0
}

/** "4 min", "2 h", "3 days". */
export function idleText(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MIN))} min`
  if (ms < 2 * DAY) return `${Math.round(ms / HOUR)} h`
  return `${Math.round(ms / DAY)} days`
}

export function moodLine(stage: PetStage, ticker: string, idleMs: number | null): string {
  if (stage === 0) return `Hatches when $${ticker} goes live on pump.fun.`
  if (idleMs === null) return 'Couldn’t read the latest trades just now.'
  const mood = petMood(stage, idleMs)
  const ago = idleText(idleMs)
  if (mood === 'happy') return `Last trade ${ago} ago. It’s in a good mood.`
  if (mood === 'calm') return `Last trade ${ago} ago. Doing fine.`
  if (mood === 'hungry') return `No trades for ${ago}. It’s getting hungry.`
  return `No trades for ${ago}. Fast asleep.`
}


/** Fan counts below this are not shown as numbers anywhere; the page invites a pat instead. */
export const SHOW_FANS_FROM = 5

/** Under the Pet button: how many people petted it today and its place on the board. */
export function fansLine(fans: number, rank: number | null, ticker: string): string {
  if (fans <= 0) return `Pet $${ticker} to put it on today’s Most loved board.`
  if (fans < SHOW_FANS_FROM) return `Pet $${ticker} to move it up today’s Most loved board.`
  const people = `${fans.toLocaleString('en-US')} ${fans === 1 ? 'person' : 'people'} petted it today`
  return rank ? `${people} · #${rank} on today’s Most loved board.` : `${people}.`
}

/** Stable creature for a coin page: FNV-1a of the subdomain. */
export function petVariant(subdomain: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < subdomain.length; i++) {
    h ^= subdomain.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

/** UTC day number, for the daily pat counter. */
export function dayOf(now: number): number {
  return Math.floor(now / DAY)
}

/** Milliseconds since `at`, or null when it's unknown. */
export function idleSince(at: number | null, now = Date.now()): number | null {
  return at ? Math.max(0, now - at) : null
}

/** The coin page line about its creator's care on /pet; null if they never looked after it. */
export function creatorCareLine(careAt: number | null, now = Date.now()): string | null {
  if (!careAt) return null
  const days = dayOf(now) - dayOf(careAt)
  if (days <= 0) return 'Its creator looked after it today.'
  if (days === 1) return 'Its creator looked after it yesterday.'
  return `Its creator last looked after it ${days} days ago.`
}
