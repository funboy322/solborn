/**
 * /api/village/og — the ten OG hats.
 *
 *   GET  → OgStatus
 *   POST → { status: OgStatus }   claim one, or move yours to this browser's pet
 *   errors: 'village-unavailable' | 'signed-out' | 'no-pet' | 'busy' | 'rate-limited'
 *     | 'all-gone' | 'not-helped' | 'pet-has-one' | 'network-has-one'
 *
 * The wallet comes from the sign-in on /pet (a signed message), the pet from
 * the race cookie. A wallet keeps its number for good: claiming again from
 * another browser moves the hat to the pet there.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { isPlayerSecret } from '@/lib/race'
import { publicIdOf } from '@/lib/race-store'
import { peekTama } from '@/lib/pet/tama-store'
import { sessionWallet } from '@/lib/pet/wallet-session'
import { dayOf } from '@/lib/pet/state'
import { loadVillagePlayer, saveVillagePlayer } from '@/lib/village/player-store'
import { OG_SLOTS, dropOgHat, giveOgHat, hasHelped, type OgStatus } from '@/lib/village/og-hat'
import { claimOg, ogTaken } from '@/lib/village/og-store'
import type { VillagePlayer } from '@/lib/village/requests'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })
const lockKey = (id: string) => `village:lock:${id}`

async function playerOf(req: NextRequest): Promise<string | null> {
  const secret = req.cookies.get(RACE_COOKIE)?.value
  return isPlayerSecret(secret) ? publicIdOf(secret) : null
}

async function statusOf(p: VillagePlayer | null, wallet: string | null): Promise<OgStatus> {
  return {
    taken: await ogTaken(),
    slots: OG_SLOTS,
    mine: p?.og ?? null,
    wallet,
    helped: p ? hasHelped(p) : false,
    hat: p?.hat ?? null,
  }
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  try {
    const [id, wallet] = await Promise.all([playerOf(req), sessionWallet(req)])
    const p = id ? await loadVillagePlayer(id, dayOf(Date.now())) : null
    return NextResponse.json(await statusOf(p, wallet))
  } catch (e) {
    console.error('[village/og] read failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  const redis = getRedis()
  try {
    const visitor = visitorKey(clientIp(req))
    const hits = await hitRateLimit(redis, `village:og:${visitor}`, 30, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const wallet = await sessionWallet(req)
    if (!wallet) return err('signed-out', 401)
    const id = await playerOf(req)
    if (!id || !(await peekTama(id))) return err('no-pet', 401)

    // The same lock as /api/village/me, so neither write loses the other's.
    if ((await redis.set(lockKey(id), 1, { nx: true, px: 5000 })) !== 'OK') return err('busy', 409)
    try {
      const day = dayOf(Date.now())
      const p = await loadVillagePlayer(id, day)
      const claim = await claimOg(wallet, id, visitor, hasHelped(p))
      if (!claim.ok) return err(claim.error, 409)
      const next = giveOgHat(p, claim.number)
      await saveVillagePlayer(id, next)
      if (claim.oldPet) await saveVillagePlayer(claim.oldPet, dropOgHat(await loadVillagePlayer(claim.oldPet, day)))
      return NextResponse.json({ status: await statusOf(next, wallet) })
    } finally {
      await redis.del(lockKey(id))
    }
  } catch (e) {
    console.error('[village/og] claim failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}
