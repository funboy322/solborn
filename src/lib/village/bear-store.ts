/**
 * Where the weekly bear is kept. Server only. Per week:
 *
 *   bear:<week>        hash hp, n, total, downAt, downBy
 *   bear:hits:<week>   sorted set player → what they took off
 *   bear:pets:<week>   hash player → how their pet looked at the last hit
 *   bear:paid:<week>   set of players who took their ears
 *
 * Hits come only from runs the server played again (lib/run/daily-server).
 */

import type { PetStage } from '@/lib/pet/sprite'
import { dayOf } from '@/lib/pet/state'
import { playerName } from '@/lib/race'
import { getRedis } from '@/lib/redis'
import { HITTERS, briefOf, leftOf, nextHp, weekOf, type BearBrief, type BearFacts, type BearHit, type BearView, type Hitter } from './bear'

const KEEP_S = 40 * 24 * 60 * 60

const bearKey = (week: number) => `bear:${week}`
const hitsKey = (week: number) => `bear:hits:${week}`
const petsKey = (week: number) => `bear:pets:${week}`
const paidKey = (week: number) => `bear:paid:${week}`

function clean(raw: Record<string, unknown> | null): BearFacts | null {
  const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0)
  if (!raw || !n(raw.hp)) return null
  return {
    n: n(raw.n) || 1,
    hp: n(raw.hp),
    total: n(raw.total),
    downAt: n(raw.downAt) || null,
    downBy: raw.downBy ? String(raw.downBy) : null,
  }
}

/** That week's bear, or null when there was none. */
async function readBear(week: number): Promise<BearFacts | null> {
  return clean(await getRedis().hgetall<Record<string, unknown>>(bearKey(week)))
}

/** This week's bear, walked in now if it hasn't yet. */
export async function ensureBear(week = weekOf(dayOf(Date.now()))): Promise<BearFacts> {
  const here = await readBear(week)
  if (here) return here
  const redis = getRedis()
  const last = await readBear(week - 1)
  const fresh: BearFacts = { n: (last?.n ?? 0) + 1, hp: nextHp(last), total: 0, downAt: null, downBy: null }
  // The number first: whoever sees the health also sees which bear it is.
  await redis.hsetnx(bearKey(week), 'n', fresh.n)
  await redis.hsetnx(bearKey(week), 'hp', fresh.hp)
  await redis.expire(bearKey(week), KEEP_S)
  return (await readBear(week)) ?? fresh
}

export interface HitterLook {
  stage: PetStage
  variant: number
  hat: string | null
}

/** Takes `hit` off the bear. Past its last health only the week's total grows. */
export async function hitBear(week: number, id: string, hit: number, look: HitterLook, now = Date.now()): Promise<BearHit> {
  const bear = await ensureBear(week)
  if (hit <= 0) return { ...briefOf(bear), hit: 0, felled: false }
  const redis = getRedis()
  const total = await redis.hincrby(bearKey(week), 'total', hit)
  const before = total - hit
  if (before >= bear.hp) return { n: bear.n, hp: bear.hp, left: 0, down: true, hit: 0, felled: false }

  const felled = total >= bear.hp
  const tx = redis.multi()
  tx.zincrby(hitsKey(week), hit, id)
  tx.hset(petsKey(week), { [id]: look })
  if (felled) tx.hset(bearKey(week), { downAt: now, downBy: id })
  for (const key of [hitsKey(week), petsKey(week)]) tx.expire(key, KEEP_S)
  await tx.exec()
  return { n: bear.n, hp: bear.hp, left: Math.max(0, bear.hp - total), down: felled, hit, felled }
}

export async function bearBrief(now = Date.now()): Promise<BearBrief> {
  return briefOf(await ensureBear(weekOf(dayOf(now))))
}

function cleanLook(raw: unknown): HitterLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<HitterLook>
  return {
    stage: Math.min(5, Math.max(1, Number(r.stage) || 1)) as PetStage,
    variant: Number(r.variant) || 0,
    hat: typeof r.hat === 'string' ? r.hat : null,
  }
}

/** The beaten bear whose ears this player earned and hasn't taken: this week's, or last week's. */
async function rewardFor(id: string, week: number, bears: readonly (BearFacts | null)[]): Promise<{ reward: number | null; taken: boolean }> {
  const redis = getRedis()
  let taken = false
  for (const [i, b] of bears.entries()) {
    if (!b?.downAt) continue
    const w = week - i
    const [hit, paid] = await Promise.all([redis.zscore(hitsKey(w), id), redis.sismember(paidKey(w), id)])
    if (hit === null) continue
    if (!paid) return { reward: w, taken: false }
    if (i === 0) taken = true
  }
  return { reward: null, taken }
}

/** The clearing as this player sees it. */
export async function bearView(id: string | null, now = Date.now()): Promise<BearView> {
  const redis = getRedis()
  const week = weekOf(dayOf(now))
  const [bear, last] = await Promise.all([ensureBear(week), readBear(week - 1)])
  const [rows, hitters, mine, owed] = await Promise.all([
    redis.zrange<(string | number)[]>(hitsKey(week), 0, HITTERS - 1, { rev: true, withScores: true }),
    redis.zcard(hitsKey(week)),
    id ? redis.zscore(hitsKey(week), id) : null,
    id ? rewardFor(id, week, [bear, last]) : { reward: null, taken: false },
  ])
  const top: { id: string; hit: number }[] = []
  for (let i = 0; i < rows.length; i += 2) top.push({ id: String(rows[i]), hit: Number(rows[i + 1]) })
  const ids = [...new Set([...top.map((r) => r.id), ...(id && mine !== null ? [id] : [])])]
  const looks = ids.length ? await redis.hmget<Record<string, unknown>>(petsKey(week), ...ids) : null
  const hitter = (who: string, hit: number): Hitter => ({
    name: playerName(who),
    ...cleanLook(looks?.[who]),
    hit,
    ...(who === id ? { you: true as const } : {}),
  })
  return {
    ...briefOf(bear),
    week,
    hitters,
    top: top.map((r) => hitter(r.id, r.hit)),
    me: id && mine !== null ? hitter(id, Number(mine)) : null,
    downBy: bear.downBy ? playerName(bear.downBy) : null,
    ...owed,
    last: last && { ...briefOf(last), left: leftOf(last) },
  }
}

/** Marks the ears as taken. False when this player has none coming. */
export async function claimBear(week: number, id: string): Promise<boolean> {
  const redis = getRedis()
  const [bear, hit] = await Promise.all([readBear(week), redis.zscore(hitsKey(week), id)])
  if (!bear?.downAt || hit === null) return false
  if ((await redis.sadd(paidKey(week), id)) !== 1) return false
  await redis.expire(paidKey(week), KEEP_S)
  return true
}

/** Puts a claim back when the ears couldn't be handed over. */
export async function unclaimBear(week: number, id: string): Promise<void> {
  await getRedis().srem(paidKey(week), id)
}

/** For the Village Post: how the bear went down on `day`, or null. */
export async function bearNews(day: number): Promise<{ n: number; hp: number; pets: number; by: string } | null> {
  const week = weekOf(day)
  const b = await readBear(week)
  if (!b?.downAt || dayOf(b.downAt) !== day || !b.downBy) return null
  return { n: b.n, hp: b.hp, pets: await getRedis().zcard(hitsKey(week)), by: playerName(b.downBy) }
}
