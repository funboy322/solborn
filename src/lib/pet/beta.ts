/**
 * The first BETA_PET_SLOTS coins launched during beta keep a blue pet for good.
 *
 * beta:coins is a sorted set of slugs scored by the time the coin page first
 * showed a live mint. A coin's number is its rank + 1. New coins join only
 * while BETA_FREE_LAUNCHES is on; coins already in keep their number after.
 */

import { BETA_FREE_LAUNCHES } from '@/lib/launch-fee'
import { getRedis } from '@/lib/redis'

export const BETA_PET_SLOTS = 50
const KEY = 'beta:coins'

/** Pure: a 0-based rank to the coin's beta number, or null past the slots. */
export function betaNumberFromRank(rank: number | null | undefined): number | null {
  return typeof rank === 'number' && rank >= 0 && rank < BETA_PET_SLOTS ? rank + 1 : null
}

/** Call only for a coin whose mint is live. Never throws: a Redis error means no badge. */
export async function betaNumber(slug: string, now = Date.now()): Promise<number | null> {
  try {
    const redis = getRedis()
    if (BETA_FREE_LAUNCHES) await redis.zadd(KEY, { nx: true }, { score: now, member: slug })
    return betaNumberFromRank(await redis.zrank(KEY, slug))
  } catch {
    return null
  }
}
