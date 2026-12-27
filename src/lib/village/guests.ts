/**
 * Traces of guests at the village houses, per UTC day, kept two days:
 *
 *   vguest:<slug>:<day>    set of hashed visitors who walked up to the house
 *   vflower:<slug>:<day>   set of hashed visitors who left it a flower
 *   vguests:<day>          hash slug → guests today
 *   vflowers:<day>         hash slug → flowers today
 *
 * Like the Most loved board, a visitor is their network address (IPv6 cut to
 * its /64), salted and hashed, never stored as is. One visitor counts once
 * per house per day, so a fresh cookie can't add a guest.
 */

import { getRedis } from '@/lib/redis'
import { countsOf, type Traces } from './traces'

const TTL = 2 * 24 * 60 * 60
const guestKey = (slug: string, day: number) => `vguest:${slug}:${day}`
const flowerKey = (slug: string, day: number) => `vflower:${slug}:${day}`
const guestsKey = (day: number) => `vguests:${day}`
const flowersKey = (day: number) => `vflowers:${day}`

export async function guestId(visitor: string, day: number): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`solborn-guest:${day}:${visitor}`))
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Every house's traces today, for the village. Empty on any Redis error. */
export async function tracesToday(day: number): Promise<Record<string, Traces>> {
  try {
    const redis = getRedis()
    const [g, f] = await Promise.all([redis.hgetall(guestsKey(day)), redis.hgetall(flowersKey(day))])
    const guests = countsOf(g)
    const flowers = countsOf(f)
    const out: Record<string, Traces> = {}
    for (const slug of new Set([...Object.keys(guests), ...Object.keys(flowers)])) {
      out[slug] = { guests: guests[slug] ?? 0, flowers: flowers[slug] ?? 0 }
    }
    return out
  } catch {
    return {}
  }
}

/** One house's traces today. */
export async function tracesOf(slug: string, day: number): Promise<Traces> {
  const redis = getRedis()
  const [g, f] = await Promise.all([redis.scard(guestKey(slug, day)), redis.scard(flowerKey(slug, day))])
  return { guests: Number(g) || 0, flowers: Number(f) || 0 }
}

async function addTo(set: string, board: string, slug: string, id: string): Promise<boolean> {
  const redis = getRedis()
  const tx = redis.multi()
  tx.sadd(set, id)
  tx.expire(set, TTL)
  const [added] = (await tx.exec()) as [number, unknown]
  if (added !== 1) return false
  await redis.hincrby(board, slug, 1)
  await redis.expire(board, TTL)
  return true
}

/** `visitor` walked up to the house. True when they're a new guest today. */
export async function addGuest(slug: string, visitor: string, day: number): Promise<boolean> {
  return addTo(guestKey(slug, day), guestsKey(day), slug, await guestId(visitor, day))
}

/** `visitor` left a flower. False when they already left one here today. */
export async function addFlower(slug: string, visitor: string, day: number): Promise<boolean> {
  const id = await guestId(visitor, day)
  await addTo(guestKey(slug, day), guestsKey(day), slug, id)
  return addTo(flowerKey(slug, day), flowersKey(day), slug, id)
}

