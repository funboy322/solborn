/**
 * The launch funnel, counted per day so we can see where people stop: how many
 * open the home page, write an idea into a kit, share its card, connect a wallet there, open
 * the launch form, save a coin page, get a launch transaction to sign, and end
 * up with a live coin. Plain counts only: no IPs,
 * wallets or cookies are stored.
 */

import { getRedis, isRedisConfigured } from '@/lib/redis'
import { dayOf } from '@/lib/pet/state'
import type { FunnelStep } from '@/lib/funnel-steps'

/** Kept long enough to compare a few months. */
const KEEP_DAYS = 120

export function funnelKey(day: number): string {
  return `funnel:${day}`
}

/** Adds one to today's count for a step. Never throws: counting must not break a launch. */
export async function countStep(step: FunnelStep, now: number = Date.now()): Promise<void> {
  if (!isRedisConfigured()) return
  try {
    const redis = getRedis()
    const key = funnelKey(dayOf(now))
    await redis.hincrby(key, step, 1)
    await redis.expire(key, KEEP_DAYS * 86_400)
  } catch (e) {
    console.error('[funnel] count failed', e instanceof Error ? e.message : e)
  }
}
