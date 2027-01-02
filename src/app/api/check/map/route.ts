/**
 * GET /api/check/map?mint=<address> → CoinMap: the biggest holders of a
 * pump.fun coin and the ties between them. Public chain data only. Errors:
 * { ok: false, error }.
 */

import { NextRequest, NextResponse } from 'next/server'
import { coinMap } from '@/lib/check-map-server'
import { CheckError } from '@/lib/check-server'
import { isMintAddress } from '@/lib/mint-address'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { getRedis, isRedisConfigured } from '@/lib/redis'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAPS_PER_HOUR = 60

const bad = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status })

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)
  const mint = req.nextUrl.searchParams.get('mint')?.trim() ?? ''
  if (!isMintAddress(mint)) return bad('mint-invalid', 400)
  try {
    const hits = await hitRateLimit(getRedis(), `check-map:${visitorKey(clientIp(req))}`, MAPS_PER_HOUR, 3_600_000)
    if (!hits.ok) return bad('too-many-tries', 429)
    return NextResponse.json(await coinMap(mint))
  } catch (e) {
    if (e instanceof CheckError) return bad(e.code, e.code === 'not-pump' || e.code === 'coin-nameless' ? 404 : 503)
    console.error('[check] map failed', e instanceof Error ? e.message : e)
    return bad('rpc-error', 502)
  }
}
