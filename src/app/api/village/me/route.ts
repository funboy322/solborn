/**
 * /api/village/me — the player's village progress, for the player in the
 * race cookie (the same pet as /pet and the race).
 *
 *   GET  → { me, day, waves }
 *   POST { action: 'feed', slug }          give the coin's pet a snack
 *   POST { action: 'game', slug, score }   Candles for the coin's pet
 *   POST { action: 'pickup', slug }        pick up the coin's lost item
 *   POST { action: 'return', slug }        hand it back
 *   POST { action: 'run', slug, acorns }   acorns picked up on the coin's chart run
 *   POST { action: 'buy', hat } | { action: 'wear', hat: string | null }
 *   POST { action: 'bear', week }          take the ears of a bear you helped beat
 *   → { me, earned? }
 *   errors: 'village-unavailable' | 'no-pet' | 'bad-request' | 'unknown-coin'
 *     | 'no-reward' | 'no-request' | 'wrong-request' | 'no-snacks' | 'busy' | 'rate-limited'
 *     | the rule errors from lib/village/requests
 *
 * Game scores and pickups come from the browser and can't be checked, so
 * every request pays a few acorns, at most ACORNS_PER_DAY a day, and acorns
 * buy only hats.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { hitRateLimit } from '@/lib/rate-limit'
import { publicIdOf } from '@/lib/race-store'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { isPlayerSecret } from '@/lib/race'
import { dayOf } from '@/lib/pet/state'
import { refundSnack, spendSnack } from '@/lib/pet/tama-store'
import { BEAR_ACORNS, bearGift } from '@/lib/village/bear'
import { claimBear, unclaimBear } from '@/lib/village/bear-store'
import { villageSnapshot } from '@/lib/village/snapshot'
import { loadVillagePlayer, saveVillagePlayer } from '@/lib/village/player-store'
import { wavesFor } from '@/lib/village/neighbours-store'
import { NO_WAVES } from '@/lib/village/neighbours'
import {
  ACORNS_PER_DAY,
  REQUEST_GAME_SCORE,
  asksToday,
  buyHat,
  complete,
  payRun,
  pickUp,
  requestKind,
  wearHat,
  type VillagePlayer,
} from '@/lib/village/requests'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

function view(p: VillagePlayer) {
  return { ...p, cap: ACORNS_PER_DAY }
}

async function playerOf(req: NextRequest): Promise<string | null> {
  const secret = req.cookies.get(RACE_COOKIE)?.value
  return isPlayerSecret(secret) ? publicIdOf(secret) : null
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  const id = await playerOf(req)
  if (!id) return err('no-pet', 401)
  try {
    const day = dayOf(Date.now())
    const [p, waves] = await Promise.all([loadVillagePlayer(id, day), wavesFor(id).catch(() => NO_WAVES)])
    return NextResponse.json({ me: view(p), day, waves })
  } catch (e) {
    console.error('[village/me] read failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  const id = await playerOf(req)
  if (!id) return err('no-pet', 401)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body.action !== 'string') return err('bad-request')
  const redis = getRedis()
  const lock = `village:lock:${id}`

  try {
    const hits = await hitRateLimit(redis, `village:act:${id}`, 240, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    // One change at a time per player, so a double click can't pay twice.
    if ((await redis.set(lock, 1, { nx: true, px: 5000 })) !== 'OK') return err('busy', 409)
    try {
      const day = dayOf(Date.now())
      const p = await loadVillagePlayer(id, day)
      const done = async (next: VillagePlayer, earned?: number) => {
        await saveVillagePlayer(id, next)
        return NextResponse.json({ me: view(next), day, ...(earned !== undefined ? { earned } : {}) })
      }

      if (body.action === 'buy' || body.action === 'wear') {
        const hat = body.hat === null ? null : typeof body.hat === 'string' ? body.hat : undefined
        if (hat === undefined || (body.action === 'buy' && hat === null)) return err('bad-request')
        const r = body.action === 'buy' ? buyHat(p, hat as string) : wearHat(p, hat)
        return 'error' in r ? err(r.error, 409) : done(r)
      }

      if (body.action === 'bear') {
        const week = Number.isInteger(body.week) ? (body.week as number) : -1
        if (!(await claimBear(week, id))) return err('no-reward', 409)
        try {
          return await done(bearGift(p), BEAR_ACORNS)
        } catch (e) {
          await unclaimBear(week, id).catch(() => {})
          throw e
        }
      }

      const slug = typeof body.slug === 'string' ? body.slug : ''
      const coin = (await villageSnapshot()).coins.find((c) => c.slug === slug)
      if (!coin) return err('unknown-coin', 404)
      if (body.action === 'run') {
        const r = payRun(p, slug, typeof body.acorns === 'number' ? body.acorns : 0)
        return done(r.player, r.earned)
      }
      if (!asksToday(coin.stage)) return err('no-request', 409)
      const kind = requestKind(slug, day)

      if (body.action === 'feed') {
        if (kind !== 'feed') return err('wrong-request', 409)
        if (p.done.includes(slug)) return err('done', 409)
        if ((await spendSnack(id)) < 0) return err('no-snacks', 409)
        const r = complete(p, slug)
        if ('error' in r) {
          await refundSnack(id)
          return err(r.error, 409)
        }
        return done(r.player, r.earned)
      }
      if (body.action === 'game') {
        if (kind !== 'game') return err('wrong-request', 409)
        const score = typeof body.score === 'number' ? body.score : 0
        if (score < REQUEST_GAME_SCORE) return err('low-score', 409)
        const r = complete(p, slug)
        return 'error' in r ? err(r.error, 409) : done(r.player, r.earned)
      }
      if (body.action === 'pickup') {
        if (kind !== 'find') return err('wrong-request', 409)
        const r = pickUp(p, slug)
        return 'error' in r ? err(r.error, 409) : done(r)
      }
      if (body.action === 'return') {
        if (kind !== 'find') return err('wrong-request', 409)
        if (p.carry !== slug) return err('not-carrying', 409)
        const r = complete(p, slug)
        return 'error' in r ? err(r.error, 409) : done(r.player, r.earned)
      }
      return err('bad-request')
    } finally {
      await redis.del(lock)
    }
  } catch (e) {
    console.error('[village/me] action failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}
