/**
 * Pets per coin page, per UTC day, all kept two days:
 *
 *   pet:<slug>:<day>       pats today (every click counts, for the Joy hearts)
 *   petfans:<slug>:<day>   set of hashed visitors who petted it today
 *   petboard:<day>         zset slug → fans today, the Most loved board
 *
 * A visitor counts once per coin per day however much they click, so the
 * board measures how many people care, not how fast one person clicks.
 * Visitors are stored as a salted SHA-256 prefix, never as an IP.
 */

import { getRedis } from '@/lib/redis'
import { dayOf } from './state'

const TTL = 2 * 24 * 60 * 60
const patKey = (slug: string, day: number) => `pet:${slug}:${day}`
const fanKey = (slug: string, day: number) => `petfans:${slug}:${day}`
const boardKey = (day: number) => `petboard:${day}`

async function fanId(visitor: string, day: number): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`solborn-pet:${day}:${visitor}`))
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface PetCounts {
  pats: number
  fans: number
  /** 1-based place on today's Most loved board, or null when nobody petted it. */
  rank: number | null
}

export async function petCounts(slug: string, now = Date.now()): Promise<PetCounts> {
  const day = dayOf(now)
  try {
    const redis = getRedis()
    const [pats, fans, rank] = await Promise.all([
      redis.get<number>(patKey(slug, day)),
      redis.scard(fanKey(slug, day)),
      redis.zrevrank(boardKey(day), slug),
    ])
    return {
      pats: Number.isFinite(Number(pats)) ? Number(pats) : 0,
      fans: Number(fans) || 0,
      rank: typeof rank === 'number' ? rank + 1 : null,
    }
  } catch {
    return { pats: 0, fans: 0, rank: null }
  }
}

/** One pat from `visitor` (the rate-limit visitor key). */
export async function addPat(slug: string, visitor: string, now = Date.now()): Promise<PetCounts & { newFan: boolean }> {
  const day = dayOf(now)
  const redis = getRedis()
  const tx = redis.multi()
  tx.incr(patKey(slug, day))
  tx.sadd(fanKey(slug, day), await fanId(visitor, day))
  tx.expire(patKey(slug, day), TTL)
  tx.expire(fanKey(slug, day), TTL)
  const [pats, added] = (await tx.exec()) as [number, number, unknown, unknown]
  if (added === 1) {
    await redis.zincrby(boardKey(day), 1, slug)
    await redis.expire(boardKey(day), TTL)
  }
  const [fans, rank] = await Promise.all([redis.scard(fanKey(slug, day)), redis.zrevrank(boardKey(day), slug)])
  return { pats: Number(pats) || 0, fans: Number(fans) || 0, rank: typeof rank === 'number' ? rank + 1 : null, newFan: added === 1 }
}

/** Today's most loved coins, most fans first. Empty on any Redis error. */
export async function mostLoved(limit: number, now = Date.now()): Promise<{ slug: string; fans: number }[]> {
  try {
    const raw = await getRedis().zrange<(string | number)[]>(boardKey(dayOf(now)), 0, limit - 1, {
      rev: true,
      withScores: true,
    })
    const out: { slug: string; fans: number }[] = []
    for (let i = 0; i + 1 < raw.length; i += 2) out.push({ slug: String(raw[i]), fans: Number(raw[i + 1]) || 0 })
    return out
  } catch {
    return []
  }
}
