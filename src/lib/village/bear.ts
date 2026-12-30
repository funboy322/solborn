/**
 * The weekly bear: it walks into the village on Monday and leaves on Sunday
 * night, UTC. Every candle in a pet's best run of the day (/run, played again
 * by the server) takes one off its health. When the village beats it, everyone
 * who hit it gets a pair of bear ears no shop sells. Pure: the rules only.
 */

import type { PetStage } from '@/lib/pet/sprite'
import type { VillagePlayer } from './requests'

const DAY_MS = 24 * 60 * 60 * 1000
export const FIRST_HP = 300
export const MIN_HP = 200
/** The most one pet can take off in a day, so it takes a village. */
export const HIT_CAP = 100
export const BEAR_ACORNS = 10
export const BEAR_HAT = 'bear'
/** Rows on the list of who hit it. */
export const HITTERS = 10

/** Weeks start on Monday. UTC day 0 was a Thursday. */
export const weekOf = (day: number) => Math.floor((day + 3) / 7)
export const weekEnds = (week: number) => ((week + 1) * 7 - 3) * DAY_MS

/** What a better run takes off: only the candles your best of the day grew by. */
export function hitOf(before: number, after: number): number {
  return Math.max(0, Math.min(HIT_CAP, after) - Math.min(HIT_CAP, before))
}

export interface BearFacts {
  /** The first bear is 1. */
  n: number
  hp: number
  /** Every candle run that week, also after it gave up. */
  total: number
  downAt: number | null
  downBy: string | null
}

/**
 * Health of the bear that comes after `last`. A beaten bear comes back half as
 * strong again, or with everything the village ran that week if that is more.
 * One that got away comes back a third weaker.
 */
export function nextHp(last: BearFacts | null): number {
  if (!last) return FIRST_HP
  const want = last.downAt ? Math.max(last.hp * 1.5, last.total) : (last.hp * 2) / 3
  return Math.max(MIN_HP, Math.round(want / 10) * 10)
}

export const leftOf = (b: BearFacts) => (b.downAt ? 0 : Math.max(0, b.hp - b.total))

/** The bear in a few numbers, for the map and the run. */
export interface BearBrief {
  n: number
  hp: number
  left: number
  down: boolean
}

export const briefOf = (b: BearFacts): BearBrief => ({ n: b.n, hp: b.hp, left: leftOf(b), down: b.downAt !== null })

/** What one saved run did to it. */
export interface BearHit extends BearBrief {
  hit: number
  /** This run finished it. */
  felled: boolean
}

export interface Hitter {
  name: string
  stage: PetStage
  variant: number
  hat: string | null
  hit: number
  you?: true
}

export interface BearView extends BearBrief {
  week: number
  hitters: number
  top: Hitter[]
  me: Hitter | null
  /** Who took the last of its health. */
  downBy: string | null
  /** The week of a beaten bear whose ears are waiting for you. */
  reward: number | null
  taken: boolean
  last: BearBrief | null
}

/** Ears on its head and acorns on top of the day's. */
export function bearGift(p: VillagePlayer): VillagePlayer {
  const hats = p.hats.includes(BEAR_HAT) ? p.hats : [...p.hats, BEAR_HAT]
  return { ...p, acorns: p.acorns + BEAR_ACORNS, hats, hat: BEAR_HAT }
}

/** "4 days", "7 h", "12 min": how long until it leaves. */
export function leavesIn(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.ceil(min / 60)
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`
}

export const bearPost = (b: BearBrief) =>
  b.down
    ? `the whole village ran a chart until the bear gave up. bear ${b.n}, ${b.hp} health, gone`
    : `there's a bear in the village with ${b.left} of ${b.hp} health left\n\nevery candle your pet survives takes one off`
