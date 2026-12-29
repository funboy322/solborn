/**
 * /api/pet/<subdomain> — pet or play with a coin's pixel pet.
 *
 *   POST → { pats, fans, rank }   (today's pats, unique fans and board place)
 *   errors: { error: 'pet-unknown' | 'pet-unavailable' | 'rate-limited' }
 *
 * Free and anonymous. 120 pats per IP per coin per hour, so the Joy hearts
 * take more than one bored visitor to fill. Each visitor counts once a day
 * toward the coin's fans and the Most loved board.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, getSubdomainOwner, isRedisConfigured, validateSubdomain } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { addPat } from '@/lib/pet/pet-store'
import { isHouseSlug } from '@/lib/house-coin'
import { isPlayerSecret } from '@/lib/race'
import { publicIdOf } from '@/lib/race-store'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { earnCoinSnack } from '@/lib/pet/tama-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface RouteProps {
  params: Promise<{ subdomain: string }>
}

export async function POST(req: NextRequest, { params }: RouteProps) {
  const { subdomain } = await params
  if (validateSubdomain(subdomain) !== null) return NextResponse.json({ error: 'pet-unknown' }, { status: 404 })
  if (!isRedisConfigured()) return NextResponse.json({ error: 'pet-unavailable' }, { status: 503 })
  try {
    if (!isHouseSlug(subdomain) && !(await getSubdomainOwner(subdomain))) return NextResponse.json({ error: 'pet-unknown' }, { status: 404 })
    const visitor = visitorKey(clientIp(req))
    const hits = await hitRateLimit(getRedis(), `pet:${subdomain}:${visitor}`, 120, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const { newFan, ...counts } = await addPat(subdomain, visitor)
    // A visitor with a pet of their own gets a snack for the first pat of this coin today.
    const secret = req.cookies.get(RACE_COOKIE)?.value
    if (newFan && isPlayerSecret(secret)) {
      await earnCoinSnack(await publicIdOf(secret)).catch((e) =>
        console.error('[pet] snack failed', e instanceof Error ? e.message : e),
      )
    }
    return NextResponse.json(counts)
  } catch (e) {
    console.error('[pet] pat failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'pet-unavailable' }, { status: 503 })
  }
}
