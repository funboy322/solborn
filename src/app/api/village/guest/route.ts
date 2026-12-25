/**
 * /api/village/guest — traces of guests at a coin's house.
 *
 *   GET  ?slug=<slug>                      → { traces }
 *   POST { action: 'visit', slug }         you walked up to the house
 *   POST { action: 'flower', slug }        you left it a flower (needs a pet)
 *   → { traces, added }, plus { warm, me } when a visit to a house in its
 *     house-warming day earned a player with a pet the bonus acorn

 *   errors: 'village-unavailable' | 'bad-request' | 'unknown-coin' | 'no-pet'
 *     | 'rate-limited'
 *
 * A guest is a network address, hashed, once per house per day (see
 * lib/village/guests), so the counts are people, not clicks.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { isPlayerSecret } from '@/lib/race'
import { publicIdOf } from '@/lib/race-store'
import { peekTama } from '@/lib/pet/tama-store'
import { dayOf } from '@/lib/pet/state'
import { villageSnapshot } from '@/lib/village/snapshot'
import { addFlower, addGuest, tracesOf } from '@/lib/village/guests'
import { loadVillagePlayer, saveVillagePlayer } from '@/lib/village/player-store'
import { ACORNS_PER_DAY } from '@/lib/village/requests'
import { WARM_ACORNS } from '@/lib/village/warm'
import type { VillageCoin } from '@/lib/village/snapshot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

async function coinOf(slug: string): Promise<VillageCoin | null> {
  return (await villageSnapshot()).coins.find((c) => c.slug === slug) ?? null
}

async function known(slug: string): Promise<boolean> {
  return (await coinOf(slug)) !== null
}

/**
 * A house-warming guest with a pet gets WARM_ACORNS once per house, on top of
 * the daily cap. Counted by pet (vwarm:<slug>), and only when the network
 * address is a new guest too, so fresh cookies on one connection don't farm it.
 */
async function warmBonus(slug: string, secret: string | undefined) {
  if (!isPlayerSecret(secret)) return null
  const id = await publicIdOf(secret)
  if (!(await peekTama(id))) return null
  const redis = getRedis()
  const tx = redis.multi()
  tx.sadd(`vwarm:${slug}`, id)
  tx.expire(`vwarm:${slug}`, 2 * 24 * 60 * 60)
  const [added] = (await tx.exec()) as [number, unknown]
  if (added !== 1) return null
  const day = dayOf(Date.now())
  const p = await loadVillagePlayer(id, day)
  const next = { ...p, acorns: p.acorns + WARM_ACORNS }
  await saveVillagePlayer(id, next)
  return { warm: WARM_ACORNS, me: { ...next, cap: ACORNS_PER_DAY } }
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  const slug = req.nextUrl.searchParams.get('slug') ?? ''
  if (!slug || slug.length > 64) return err('bad-request')
  try {
    if (!(await known(slug))) return err('unknown-coin', 404)
    return NextResponse.json({ traces: await tracesOf(slug, dayOf(Date.now())) })
  } catch (e) {
    console.error('[village/guest] read failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const action = body?.action
  const slug = typeof body?.slug === 'string' ? body.slug : ''
  if ((action !== 'visit' && action !== 'flower') || !slug || slug.length > 64) return err('bad-request')
  const secret = req.cookies.get(RACE_COOKIE)?.value
  if (action === 'flower' && !isPlayerSecret(secret)) return err('no-pet', 401)
  try {
    // A flower comes from a pet that was really hatched, not just a cookie.
    if (action === 'flower' && !(await peekTama(await publicIdOf(secret as string)))) return err('no-pet', 401)
    const visitor = visitorKey(clientIp(req))
    const hits = await hitRateLimit(getRedis(), `village:guest:${visitor}`, 200, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const coin = await coinOf(slug)
    if (!coin) return err('unknown-coin', 404)
    const day = dayOf(Date.now())
    const added = action === 'visit' ? await addGuest(slug, visitor, day) : await addFlower(slug, visitor, day)
    const bonus = action === 'visit' && added && coin.warm ? await warmBonus(slug, secret) : null
    return NextResponse.json({ traces: await tracesOf(slug, day), added, ...bonus })
  } catch (e) {
    console.error('[village/guest] write failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}
