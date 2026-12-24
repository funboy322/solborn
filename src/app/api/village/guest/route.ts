/**
 * /api/village/guest — traces of guests at a coin's house.
 *
 *   GET  ?slug=<slug>                      → { traces }
 *   POST { action: 'visit', slug }         you walked up to the house
 *   POST { action: 'flower', slug }        you left it a flower (needs a pet)
 *   → { traces, added }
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

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

async function known(slug: string): Promise<boolean> {
  return (await villageSnapshot()).coins.some((c) => c.slug === slug)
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
    if (!(await known(slug))) return err('unknown-coin', 404)
    const day = dayOf(Date.now())
    const added = action === 'visit' ? await addGuest(slug, visitor, day) : await addFlower(slug, visitor, day)
    return NextResponse.json({ traces: await tracesOf(slug, day), added })
  } catch (e) {
    console.error('[village/guest] write failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}
