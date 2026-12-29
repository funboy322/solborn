/**
 * The player's pet as a small tamagotchi. Pure: no clock, no storage.
 *
 * Three needs, each 0-100, drain while time passes: food, joy and energy.
 * Sleeping refills energy over an hour and slows the rest. Nothing dies: an
 * empty pet just looks sad or dozes off. Snacks are earned (a daily gift,
 * races won or tied, the first pat of a coin each day, a good candle game)
 * and spent on Feed. Every source has a daily cap, so grinding is pointless.
 * The pet grows with days of care plus races won.
 */

import type { PetMood } from './sprite'

const MIN = 60 * 1000
const HOUR = 60 * MIN

export const MAX_SNACKS = 20
export const SLEEP_MS = HOUR
export const FEED_GAIN = 35
export const GAME_ENERGY = 15
export const GAME_SECONDS = 20
/** Candles caught (net) for a game to earn a snack. */
export const GAME_SNACK_SCORE = 12
export const GAME_SNACKS_PER_DAY = 3
export const COIN_SNACKS_PER_DAY = 5
export const RACE_SNACKS = 2
const MAX_SCORE = 60

/** Full to empty, awake. */
const DRAIN_MS = { food: 16 * HOUR, joy: 20 * HOUR, energy: 30 * HOUR }

export interface Needs {
  food: number
  joy: number
  energy: number
  /** When these values were true (ms). */
  at: number
  /** Asleep until this time (ms); 0 when awake. */
  sleepUntil: number
}

export const freshNeeds = (now: number): Needs => ({ food: 80, joy: 80, energy: 100, at: now, sleepUntil: 0 })

const clamp = (v: number) => Math.max(0, Math.min(100, v))

/** The needs moved forward to `now`. While asleep, energy fills in SLEEP_MS and food and joy drain at half speed. */
export function needsAt(n: Needs, now: number): Needs {
  if (now <= n.at) return n
  const asleepUntil = Math.min(Math.max(n.sleepUntil, n.at), now)
  const slept = asleepUntil - n.at
  const awake = now - n.at - slept
  return {
    food: clamp(n.food - (100 * (awake + slept / 2)) / DRAIN_MS.food),
    joy: clamp(n.joy - (100 * (awake + slept / 2)) / DRAIN_MS.joy),
    energy: clamp(n.energy + (100 * slept) / SLEEP_MS - (100 * awake) / DRAIN_MS.energy),
    at: now,
    sleepUntil: n.sleepUntil > now ? n.sleepUntil : 0,
  }
}

export const isAsleep = (n: Needs, now: number) => n.sleepUntil > now

/** 0-4 hearts for a need. */
export const hearts = (v: number) => Math.max(0, Math.min(4, Math.ceil(v / 25)))

export function tamaMood(n: Needs, now: number): PetMood {
  if (isAsleep(n, now) || n.energy <= 0) return 'asleep'
  if (n.food < 25) return 'hungry'
  if (Math.min(n.food, n.joy) >= 60) return 'happy'
  return 'calm'
}

export function tamaMoodText(n: Needs, now: number): string {
  if (isAsleep(n, now)) return 'Sleeping. Energy comes back while it naps.'
  if (n.energy <= 0) return 'Too tired to stand. Put it to bed.'
  if (n.food < 25) return 'Hungry. A snack would fix that.'
  if (n.joy < 25) return 'Bored. Play a round of Candles with it.'
  if (n.energy < 25) return 'Getting sleepy.'
  if (Math.min(n.food, n.joy) >= 60) return 'Fed, happy and wide awake.'
  return 'Doing fine. Could use some attention.'
}

export type TamaAction = 'feed' | 'sleep' | 'wake' | 'game'

export type ActionResult =
  | { ok: true; needs: Needs; snacksUsed: number; earned: number; care: boolean }
  | { ok: false; error: 'asleep' | 'no-snacks' | 'full' | 'too-tired' | 'awake' | 'rested' }

/**
 * One action at `now` on needs already moved to `now`. `snacks` is what the
 * player holds; `gameSnacksToday` how many snacks games paid out today.
 */
export function act(
  n: Needs,
  action: TamaAction,
  now: number,
  opts: { snacks: number; score?: number; gameSnacksToday: number },
): ActionResult {
  const asleep = isAsleep(n, now)
  switch (action) {
    case 'feed':
      if (asleep) return { ok: false, error: 'asleep' }
      if (opts.snacks < 1) return { ok: false, error: 'no-snacks' }
      if (n.food >= 95) return { ok: false, error: 'full' }
      return { ok: true, needs: { ...n, food: clamp(n.food + FEED_GAIN) }, snacksUsed: 1, earned: 0, care: true }
    case 'sleep':
      if (asleep) return { ok: false, error: 'asleep' }
      if (n.energy >= 95) return { ok: false, error: 'rested' }
      return { ok: true, needs: { ...n, sleepUntil: now + SLEEP_MS }, snacksUsed: 0, earned: 0, care: false }
    case 'wake':
      if (!asleep) return { ok: false, error: 'awake' }
      return { ok: true, needs: { ...n, sleepUntil: 0 }, snacksUsed: 0, earned: 0, care: false }
    case 'game': {
      if (asleep) return { ok: false, error: 'asleep' }
      if (n.energy < GAME_ENERGY) return { ok: false, error: 'too-tired' }
      const score = Math.max(0, Math.min(MAX_SCORE, Math.floor(opts.score ?? 0)))
      const earned = score >= GAME_SNACK_SCORE && opts.gameSnacksToday < GAME_SNACKS_PER_DAY ? 1 : 0
      return {
        ok: true,
        needs: { ...n, joy: clamp(n.joy + Math.min(40, 10 + score * 2)), energy: clamp(n.energy - GAME_ENERGY) },
        snacksUsed: 0,
        earned,
        care: true,
      }
    }
  }
}

/** Snacks from the daily gift: 2, or 3 from a 7-day streak on. */
export const giftSize = (streak: number) => (streak >= 7 ? 3 : 2)

/** The streak after visiting on `day`, given the last gift day. */
export function nextStreak(lastGiftDay: number | null, streak: number, day: number): number {
  if (lastGiftDay === day) return streak
  return lastGiftDay === day - 1 ? streak + 1 : 1
}
