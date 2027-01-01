/**
 * POST /api/funnel { step } — steps only the browser can see: a visit, a
 * coin's card shared, a wallet connected on a kit, the launch form opened, the dev check opened.
 * Each is sent once per browser per day and capped per network. The other steps are counted by the
 * server routes that do the work, so they can't be inflated from here.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { countStep } from '@/lib/funnel'
import { isBrowserStep } from '@/lib/funnel-steps'

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return new NextResponse(null, { status: 204 })
  // Pages loaded before steps existed send no body: that is a visit.
  const body = (await req.json().catch(() => null)) as { step?: unknown } | null
  const step = body ? body.step : 'visit'
  if (!isBrowserStep(step)) return new NextResponse(null, { status: 400 })
  try {
    const hits = await hitRateLimit(getRedis(), `funnel:${step}:${visitorKey(clientIp(req))}`, 5, 24 * 60 * 60 * 1000)
    if (hits.ok) await countStep(step)
  } catch {
    // A visit that isn't counted is fine.
  }
  return new NextResponse(null, { status: 204 })
}
