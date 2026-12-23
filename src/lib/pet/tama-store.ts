/**
 * The player's tamagotchi in Redis: one hash per player, tama:<publicId>.
 *
 *   v           JSON Needs (food, joy, energy, at, sleepUntil)
 *   snacks      held snacks (HINCRBY from races and coin pats; capped on read)
 *   careDays    days the player fed it or played with it; careDay = last such UTC day
 *   streak      daily visits in a row; giftDay = last daily gift UTC day
 *   gameSnacks  snacks games paid today; gameDay = that day
 *   coinSnacks  snacks coin pats paid today; coinDay = that day
 *
 * Kept 400 days after the last write. Opening the pet hatches it: it sets
 * firstAt on the race stats too, so the race shows the same pet.
 */

import { getRedis } from '@/lib/redis'
import { dayOf } from './state'
import {
  COIN_SNACKS_PER_DAY,
  GAME_SNACKS_PER_DAY,
  MAX_SNACKS,
  act,
  freshNeeds,
  giftSize,
  needsAt,
  nextStreak,
  type Needs,
  type TamaAction,
} from './tama'

const TTL = 400 * 24 * 60 * 60
const key = (id: string) => `tama:${id}`
/** Same key race-store.ts uses for a player's stats. */
const raceStatsKey = (id: string) => `race:stats:${id}`

export interface TamaState {
  needs: Needs
  snacks: number
  careDays: number
  streak: number
  /** Snacks still to earn today from games and from coin pats. */
  gameSnacksLeft: number
  coinSnacksLeft: number
  /** Snacks the daily gift just gave, 0 when it was already collected today. */
  gift: number
}

type Raw = Record<string, string | number | null>

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

function parseNeeds(v: unknown, now: number): Needs | null {
  try {
    const n = (typeof v === 'string' ? JSON.parse(v) : v) as Needs
    return n && typeof n.food === 'number' && typeof n.at === 'number' ? n : null
  } catch {
    return freshNeeds(now)
  }
}

function view(raw: Raw, needs: Needs, day: number, gift: number): TamaState {
  return {
    needs,
    snacks: Math.min(MAX_SNACKS, Math.max(0, num(raw.snacks))),
    careDays: num(raw.careDays),
    streak: num(raw.streak),
    gameSnacksLeft: GAME_SNACKS_PER_DAY - (num(raw.gameDay) === day ? num(raw.gameSnacks) : 0),
    coinSnacksLeft: COIN_SNACKS_PER_DAY - (num(raw.coinDay) === day ? num(raw.coinSnacks) : 0),
    gift,
  }
}

/** Today's needs and counters; hatches a new pet and pays the daily gift. */
export async function openTama(id: string, now = Date.now()): Promise<TamaState> {
  const redis = getRedis()
  const day = dayOf(now)
  const raw = ((await redis.hgetall(key(id))) ?? {}) as Raw
  const stored = parseNeeds(raw.v, now)
  const needs = needsAt(stored ?? freshNeeds(now), now)
  const update: Record<string, string | number> = { v: JSON.stringify(needs) }

  let gift = 0
  if (num(raw.giftDay) !== day) {
    const streak = nextStreak(raw.giftDay == null ? null : num(raw.giftDay), num(raw.streak), day)
    gift = Math.max(0, Math.min(giftSize(streak), MAX_SNACKS - num(raw.snacks)))
    update.streak = streak
    update.giftDay = day
    update.snacks = Math.min(MAX_SNACKS, num(raw.snacks) + gift)
  } else if (num(raw.snacks) > MAX_SNACKS) {
    update.snacks = MAX_SNACKS
  }

  const tx = redis.multi()
  tx.hset(key(id), update)
  tx.expire(key(id), TTL)
  if (!stored) tx.hsetnx(raceStatsKey(id), 'firstAt', now)
  await tx.exec()
  return view({ ...raw, ...update }, needs, day, gift)
}

export type TamaActionResult = { ok: true; state: TamaState; earned: number } | { ok: false; error: string }

export async function tamaAction(id: string, action: TamaAction, score: number | undefined, now = Date.now()): Promise<TamaActionResult> {
  const state = await openTama(id, now)
  const day = dayOf(now)
  const gameSnacksToday = GAME_SNACKS_PER_DAY - state.gameSnacksLeft
  const r = act(state.needs, action, now, { snacks: state.snacks, score, gameSnacksToday })
  if (!r.ok) return r

  const redis = getRedis()
  const raw = ((await redis.hgetall(key(id))) ?? {}) as Raw
  const update: Record<string, string | number> = { v: JSON.stringify(r.needs) }
  const snacks = Math.min(MAX_SNACKS, Math.max(0, num(raw.snacks) - r.snacksUsed + r.earned))
  update.snacks = snacks
  if (r.care && num(raw.careDay) !== day) {
    update.careDay = day
    update.careDays = num(raw.careDays) + 1
  }
  if (action === 'game') {
    update.gameDay = day
    update.gameSnacks = (num(raw.gameDay) === day ? num(raw.gameSnacks) : 0) + r.earned
  }
  await redis.hset(key(id), update)
  return { ok: true, state: view({ ...raw, ...update }, r.needs, day, 0), earned: r.earned }
}

/** Needs and care days for showing the pet elsewhere; null if it was never opened. */
export async function peekTama(id: string, now = Date.now()): Promise<{ needs: Needs; careDays: number } | null> {
  try {
    const raw = ((await getRedis().hgetall(key(id))) ?? {}) as Raw
    const stored = parseNeeds(raw.v, now)
    return stored ? { needs: needsAt(stored, now), careDays: num(raw.careDays) } : null
  } catch {
    return null
  }
}

/** Snacks for a coin pat, at most COIN_SNACKS_PER_DAY a day. Only for a pet that exists. */
export async function earnCoinSnack(id: string, now = Date.now()): Promise<void> {
  const redis = getRedis()
  const day = dayOf(now)
  const raw = ((await redis.hgetall(key(id))) ?? {}) as Raw
  if (!raw.v) return
  const used = num(raw.coinDay) === day ? num(raw.coinSnacks) : 0
  if (used >= COIN_SNACKS_PER_DAY || num(raw.snacks) >= MAX_SNACKS) return
  await redis.hset(key(id), { coinDay: day, coinSnacks: used + 1, snacks: num(raw.snacks) + 1 })
}
