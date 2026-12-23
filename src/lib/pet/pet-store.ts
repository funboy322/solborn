/**
 * Daily pat counter per coin page: pet:<slug>:<utc day> in Redis, kept two
 * days. Pets and plays both count.
 */

import { getRedis } from '@/lib/redis'
import { dayOf } from './state'

const key = (slug: string, now: number) => `pet:${slug}:${dayOf(now)}`

export async function patsToday(slug: string, now = Date.now()): Promise<number> {
  try {
    const n = await getRedis().get<number>(key(slug, now))
    return Number.isFinite(Number(n)) ? Number(n) : 0
  } catch {
    return 0
  }
}

export async function addPat(slug: string, now = Date.now()): Promise<number> {
  const redis = getRedis()
  const n = await redis.incr(key(slug, now))
  if (n === 1) await redis.expire(key(slug, now), 2 * 24 * 60 * 60)
  return n
}
