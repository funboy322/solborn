/**
 * Run of the day: one chart for everyone, a new one every UTC midnight, with
 * other players' runs beside yours. The parts the browser needs too; the
 * server side is in ./daily-server.
 */

import type { PetStage } from '@/lib/pet/sprite'
import type { BearBrief } from '@/lib/village/bear'
import type { Block } from './level'

const DAY_MS = 24 * 60 * 60 * 1000
export const BOARD_SIZE = 10
export const GHOSTS = 4
/** Each ghost starts this many steps (0.2 s) before the next, so the pack doesn't run in one spot. */
export const GHOST_LEAD = 24

export interface Runner {
  name: string
  stage: PetStage
  variant: number
  hat: string | null
  candles: number
  acorns: number
  /** Where the run ended, in scene pixels from the start. */
  x: number
  rank: number
  you?: true
}

export interface Ghost extends Runner {
  log: number[]
}

export interface DailyBoard {
  /** How many pets ran today's chart. */
  runners: number
  top: Runner[]
  me: Runner | null
  /** The next one up from you, or the last on the board when you haven't run. */
  next: { name: string; candles: number } | null
  ghosts: Ghost[]
}

export interface DailyChart {
  day: number
  /** Null for a coin without a page here. */
  slug: string | null
  ticker: string
  level: Block[]
  hours: number
}

export interface DailyView extends DailyChart, DailyBoard {
  /** The player's public id, for the challenge link. */
  id: string | null
  yesterday: { name: string; candles: number } | null
  /** The bear in the village this week. Null when it couldn't be read. */
  bear: BearBrief | null
  /** Who sent the challenge link: null when they haven't run today's chart. */
  rival?: { name: string; candles: number } | null
}

export const dayEnds = (day: number) => (day + 1) * DAY_MS

export function untilText(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60000))
  const h = Math.floor(min / 60)
  return h === 0 ? `${min} min` : min % 60 === 0 ? `${h} h` : `${h} h ${min % 60} min`
}

/** Candles first, then acorns, then who got there earlier in the day. One number, so Redis can sort it. */
export function rankScore(candles: number, acorns: number, day: number, now: number): number {
  const late = Math.min(0.999, Math.max(0, (now - day * DAY_MS) / DAY_MS))
  return candles * 1000 + Math.min(999, acorns) + (1 - late) * 0.999
}

/**
 * Whose ghosts to run with, as positions on a board of `count`, best first.
 * With a run of your own: you and the ones just above. Without: the best, the
 * last, and some in between, so there is always somebody to catch.
 */
export function pickGhosts(count: number, mine: number | null, rival: number | null): number[] {
  const want: number[] = []
  const add = (i: number | null) => {
    if (i !== null && i >= 0 && i < count && !want.includes(i) && want.length < GHOSTS) want.push(i)
  }
  add(rival)
  if (mine !== null) for (const i of [mine, mine - 1, mine - 2, 0, mine + 1, mine + 2, mine + 3]) add(i)
  else for (const i of [0, count - 1, Math.floor(count / 2), Math.floor(count / 4)]) add(i)
  return want.sort((a, b) => a - b)
}
