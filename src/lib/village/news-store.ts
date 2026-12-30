/**
 * Where the Village Post's news is kept. Server only.
 *
 *   vbest              hash slug → the furthest district the coin ever reached
 *   vnews:<day>        list of that day's milestones, kept KEEP_DAYS
 *   vnews:ed:<day>     a finished day's edition, frozen while its Most loved
 *                      board and flowers (kept two days) still exist
 *   vnews:since        the day the Post started; nothing before it was seen
 *   vborn              hash slug → when a coin moved in (after the Post started),
 *                      for the house-warming
 *   vgrad              hash slug → when it graduated here, for the party
 *
 * The very first run only fills vbest: coins that were already in the village
 * are not news.
 */

import { getRedis } from '@/lib/redis'
import { dayOf } from '@/lib/pet/state'
import { mostLoved } from '@/lib/pet/pet-store'
import { bearNews } from './bear-store'
import { tracesToday } from './guests'
import { districtOf } from './layout'
import { buildEdition, cleanEdition, cleanEvent, milestones, type Edition, type Ranked } from './news'
import type { VillageCoin } from './snapshot'

export const KEEP_DAYS = 35
const KEEP = KEEP_DAYS * 24 * 60 * 60
const DAY_MS = 86_400_000
const BEST = 'vbest'
const eventsKey = (day: number) => `vnews:${day}`
const editionKey = (day: number) => `vnews:ed:${day}`
const SINCE = 'vnews:since'
const BORN = 'vborn'
const GRAD = 'vgrad'

/** Today's UTC day number. */
export function todayDay(): number {
  return dayOf(Date.now())
}

/** slug → when it moved in, for coins that moved in after the Post started. */
export async function bornTimes(): Promise<Record<string, unknown>> {
  return (await getRedis().hgetall<Record<string, unknown>>(BORN).catch(() => null)) ?? {}
}

/** slug → when it graduated while living in the village. */
export async function graduationTimes(): Promise<Record<string, unknown>> {
  return (await getRedis().hgetall<Record<string, unknown>>(GRAD).catch(() => null)) ?? {}
}

/** The first day the Post covers, or null before it has started. */
export async function postSince(): Promise<number | null> {
  const v = Number(await getRedis().get(SINCE).catch(() => null))
  return Number.isInteger(v) && v > 0 ? v : null
}

/** Note the coins that reached a new district. Never throws. */
export async function recordMilestones(coins: readonly VillageCoin[], now = Date.now()): Promise<void> {
  try {
    const redis = getRedis()
    const best = (await redis.hgetall<Record<string, unknown>>(BEST)) ?? {}
    const first = Object.keys(best).length === 0
    const placed = coins.map((c) => ({ slug: c.slug, ticker: c.ticker, district: districtOf(c.stage) }))
    const { events, updates } = milestones(best, placed, now)
    if (Object.keys(updates).length === 0) return
    await redis.hset(BEST, updates)
    if (first) await redis.set(SINCE, dayOf(now), { nx: true })
    if (first || events.length === 0) return
    const born = Object.fromEntries(events.filter((e) => e.from === null).map((e) => [e.slug, e.at]))
    if (Object.keys(born).length > 0) await redis.hset(BORN, born)
    // A coin that moved in already graduated has nothing to celebrate today.
    const grads = Object.fromEntries(events.filter((e) => e.to === 'graduates' && e.from !== null).map((e) => [e.slug, e.at]))
    if (Object.keys(grads).length > 0) await redis.hset(GRAD, grads)
    const key = eventsKey(dayOf(now))
    await redis.rpush(key, ...events.map((e) => JSON.stringify(e)))
    await redis.expire(key, KEEP)
  } catch (e) {
    console.error('[village] milestones failed', e instanceof Error ? e.message : e)
  }
}

/**
 * The edition for `day`. `tickers` maps slug → ticker for the coins in the
 * village now. Null for days in the future or past what we keep.
 */
export async function getEdition(day: number, tickers: ReadonlyMap<string, string>, now = Date.now()): Promise<Edition | null> {
  const today = dayOf(now)
  if (!Number.isInteger(day) || day > today || day < today - KEEP_DAYS + 1) return null
  const redis = getRedis()
  if (day < today) {
    const frozen = cleanEdition(await redis.get(editionKey(day)).catch(() => null))
    if (frozen) return frozen
  }

  const [raw, loved, traces, bear] = await Promise.all([
    redis.lrange(eventsKey(day), 0, 499).catch(() => [] as unknown[]),
    mostLoved(5, day * DAY_MS),
    tracesToday(day),
    bearNews(day).catch(() => null),
  ])
  const events = raw.map(cleanEvent).filter((e) => e !== null)
  const named = (slug: string, count: number): Ranked[] => {
    const ticker = tickers.get(slug)
    return ticker ? [{ slug, ticker, count }] : []
  }
  const edition = buildEdition(
    day,
    events,
    loved.flatMap((l) => named(l.slug, l.fans)),
    Object.entries(traces).flatMap(([slug, t]) => named(slug, t.flowers)),
    bear,
  )
  // Yesterday is over and its boards still exist: keep it as it is.
  if (day === today - 1) await redis.set(editionKey(day), edition, { ex: KEEP }).catch(() => {})
  return edition
}
