/**
 * /api/pet/<subdomain> — pet or play with a coin's pixel pet.
 *
 *   POST → { pats }   (today's count for this coin)
 *   errors: { error: 'pet-unknown' | 'pet-unavailable' | 'rate-limited' }
 *
 * Free and anonymous. 120 pats per IP per coin per hour, so the Joy hearts
 * take more than one bored visitor to fill.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, getSubdomainOwner, isRedisConfigured, validateSubdomain } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { addPat } from '@/lib/pet/pet-store'
import { isHouseSlug } from '@/lib/house-coin'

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
    const hits = await hitRateLimit(getRedis(), `pet:${subdomain}:${visitorKey(clientIp(req))}`, 120, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    return NextResponse.json({ pats: await addPat(subdomain) })
  } catch (e) {
    console.error('[pet] pat failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'pet-unavailable' }, { status: 503 })
  }
}
