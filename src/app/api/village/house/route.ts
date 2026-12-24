/**
 * /api/village/house — how a coin's house looks in the village.
 *
 *   GET  ?slug=<slug>                → { decor }
 *   POST { slug, decor }             → { decor }   (signed-in creator of that coin only)
 *   errors: 'unavailable' | 'bad-request' | 'signed-out' | 'not-yours' | 'rate-limited'
 *
 * The creator signs in on /pet (wallet session cookie). Choices only, no free text.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, getSubdomainOwner, isRedisConfigured } from '@/lib/redis'
import { hitRateLimit } from '@/lib/rate-limit'
import { sessionWallet } from '@/lib/pet/wallet-session'
import { cleanDecor, decorKey, isDecor, isPlain } from '@/lib/village/decor'
import { CACHE_KEY } from '@/lib/village/snapshot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/
const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('unavailable', 503)
  const slug = req.nextUrl.searchParams.get('slug') ?? ''
  if (!SLUG.test(slug)) return err('bad-request')
  const decor = cleanDecor(await getRedis().get(decorKey(slug)).catch(() => null))
  return NextResponse.json({ decor }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('unavailable', 503)
  const body = (await req.json().catch(() => null)) as { slug?: unknown; decor?: unknown } | null
  const slug = typeof body?.slug === 'string' ? body.slug : ''
  if (!SLUG.test(slug) || !isDecor(body?.decor)) return err('bad-request')

  const wallet = await sessionWallet(req)
  if (!wallet) return err('signed-out', 401)
  if ((await getSubdomainOwner(slug)) !== wallet) return err('not-yours', 403)

  const redis = getRedis()
  const hits = await hitRateLimit(redis, `village:house:${wallet}`, 60, 60 * 60 * 1000)
  if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })

  const decor = cleanDecor(body.decor)
  if (isPlain(decor)) await redis.del(decorKey(slug))
  else await redis.set(decorKey(slug), decor)
  // Show it on the street now rather than in a minute.
  await redis.del(CACHE_KEY).catch(() => {})
  return NextResponse.json({ decor })
}
