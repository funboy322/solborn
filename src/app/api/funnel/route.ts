/**
 * POST /api/funnel — the home page reports one visit per browser per day.
 * Only "visit" is accepted from the browser; the other steps are counted by
 * the server routes that do the work, so they can't be inflated from outside.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { countStep } from '@/lib/funnel'

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return new NextResponse(null, { status: 204 })
  try {
    const hits = await hitRateLimit(getRedis(), `funnel:${visitorKey(clientIp(req))}`, 5, 24 * 60 * 60 * 1000)
    if (hits.ok) await countStep('visit')
  } catch {
    // A visit that isn't counted is fine.
  }
  return new NextResponse(null, { status: 204 })
}
