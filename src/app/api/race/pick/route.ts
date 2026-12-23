/**
 * /api/race/pick — call a race.
 *
 *   POST { pairId, side: 'a' | 'b' } → { pick }
 *   errors: { error: 'invalid-json' | 'race-bad-pick' | 'race-unavailable'
 *             | 'rate-limited' | 'race-too-many-players' | 'race-closed'
 *             | 'race-unknown-pair' | 'race-already-picked' | 'race-read-failed' }
 *
 * One pick per pair per player. 40 picks per IP per hour, and at most 3 new
 * players per IP per day, so the board can't be farmed by clearing cookies.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { isSide, roundOfPair } from '@/lib/race'
import { hasPlayed, placePick, publicIdOf } from '@/lib/race-store'
import { playerSecret, setPlayerCookie } from '@/lib/race-cookie'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const HOUR_MS = 60 * 60 * 1000

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status })
}

export async function POST(req: NextRequest) {
  let body: { pairId?: unknown; side?: unknown }
  try {
    body = (await req.json()) as { pairId?: unknown; side?: unknown }
  } catch {
    return bad('invalid-json')
  }
  if (roundOfPair(body.pairId) === null || !isSide(body.side)) return bad('race-bad-pick')
  if (!isRedisConfigured()) return bad('race-unavailable', 503)

  const { secret, fresh } = playerSecret(req)
  const player = await publicIdOf(secret)
  const ip = visitorKey(clientIp(req))

  try {
    const redis = getRedis()
    const hits = await hitRateLimit(redis, `race-pick:${ip}`, 40, HOUR_MS)
    if (!hits.ok) return bad('rate-limited', 429, { retryInMs: hits.retryInMs })
    if (fresh || !(await hasPlayed(player))) {
      const newcomers = await hitRateLimit(redis, `race-new:${ip}`, 3, 24 * HOUR_MS)
      if (!newcomers.ok) return bad('race-too-many-players', 429, { retryInMs: newcomers.retryInMs })
    }

    const result = await placePick(player, body.pairId as string, body.side)
    if ('error' in result) return bad(result.error, result.error === 'race-read-failed' ? 502 : 409)
    const res = NextResponse.json({ pick: result.pick })
    if (fresh) setPlayerCookie(res, secret)
    return res
  } catch (e) {
    console.error('[race] pick failed', e instanceof Error ? e.message : e)
    return bad('race-unavailable', 503)
  }
}
