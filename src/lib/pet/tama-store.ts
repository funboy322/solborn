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

/*
 * A coin's pet as its creator's tamagotchi: tama:coin:<slug>, with v (Needs),
 * careDays/careDay and careAt (last feed or game, ms). Snacks and the daily
 * game-snack cap come from the creator's own pet (tama:<publicId>): one
 * pantry for all their pets.
 */
const coinKey = (slug: string) => `tama:coin:${slug}`

export interface CoinTamaState {
  needs: Needs
  careDays: number
  careAt: number | null
}

function coinView(raw: Raw, needs: Needs): CoinTamaState {
  return { needs, careDays: num(raw.careDays), careAt: num(raw.careAt) || null }
}

/** Needs for coin pets, moved to now. A pet nobody has looked after yet starts fresh. */
export async function peekCoinTamas(slugs: string[], now = Date.now()): Promise<CoinTamaState[]> {
  if (!slugs.length) return []
  const tx = getRedis().multi()
  for (const s of slugs) tx.hgetall(coinKey(s))
  const raws = (await tx.exec()) as (Raw | null)[]
  return raws.map((raw) => coinView(raw ?? {}, needsAt(parseNeeds(raw?.v, now) ?? freshNeeds(now), now)))
}

/** When the creator last fed or played with this coin's pet; null if never. */
export async function coinCareAt(slug: string): Promise<number | null> {
  try {
    return num(await getRedis().hget(coinKey(slug), 'careAt')) || null
  } catch {
    return null
  }
}

export type CoinTamaActionResult =
  | { ok: true; coin: CoinTamaState; player: TamaState; earned: number }
  | { ok: false; error: string }

/** One action on a coin's pet by player `id` (the caller has checked they created the coin). */
export async function coinTamaAction(
  slug: string,
  id: string,
  action: TamaAction,
  score: number | undefined,
  now = Date.now(),
): Promise<CoinTamaActionResult> {
  const player = await openTama(id, now)
  const [coin] = await peekCoinTamas([slug], now)
  const day = dayOf(now)
  const r = act(coin.needs, action, now, {
    snacks: player.snacks,
    score,
    gameSnacksToday: GAME_SNACKS_PER_DAY - player.gameSnacksLeft,
  })
  if (!r.ok) return r

  const redis = getRedis()
  const [rawCoin, rawPlayer] = await Promise.all([redis.hgetall(coinKey(slug)), redis.hgetall(key(id))]) as [Raw | null, Raw | null]
  const c: Record<string, string | number> = { v: JSON.stringify(r.needs) }
  if (r.care) {
    c.careAt = now
    if (num(rawCoin?.careDay) !== day) {
      c.careDay = day
      c.careDays = num(rawCoin?.careDays) + 1
    }
  }
  const p: Record<string, string | number> = {
    snacks: Math.min(MAX_SNACKS, Math.max(0, num(rawPlayer?.snacks) - r.snacksUsed + r.earned)),
  }
  if (action === 'game') {
    p.gameDay = day
    p.gameSnacks = (num(rawPlayer?.gameDay) === day ? num(rawPlayer?.gameSnacks) : 0) + r.earned
  }
  const tx = redis.multi()
  tx.hset(coinKey(slug), c)
  tx.expire(coinKey(slug), TTL)
  tx.hset(key(id), p)
  await tx.exec()
  return {
    ok: true,
    coin: coinView({ ...(rawCoin ?? {}), ...c }, r.needs),
    player: view({ ...(rawPlayer ?? {}), ...p }, player.needs, day, 0),
    earned: r.earned,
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

// Take one snack only if there is one: check and decrement in one step.
const SPEND_SNACK_SCRIPT = `local s = tonumber(redis.call("HGET", KEYS[1], "snacks") or "0")
if s and s >= 1 then return redis.call("HINCRBY", KEYS[1], "snacks", -1) else return -1 end`

/** Spend one of the player's snacks (for a village request). Returns snacks left, or -1 when there were none. */
export async function spendSnack(id: string): Promise<number> {
  return Number(await getRedis().eval(SPEND_SNACK_SCRIPT, [key(id)], []))
}

/** Give a snack back, when what it was spent on failed after all. */
export async function refundSnack(id: string): Promise<void> {
  await getRedis().hincrby(key(id), 'snacks', 1)
}
