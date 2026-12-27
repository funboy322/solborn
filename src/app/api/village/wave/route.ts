/**
 * /api/village/wave — wave at another player's pet in the village.
 *
 *   POST { to: publicId } → { added }   false when you already waved today
 *   errors: 'village-unavailable' | 'bad-request' | 'no-pet' | 'not-here' | 'rate-limited'
 *
 * Waves earn nothing. The other player sees them on their next visit.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { isPlayerSecret, isPublicId } from '@/lib/race'
import { publicIdOf } from '@/lib/race-store'
import { peekTama } from '@/lib/pet/tama-store'
import { neighboursNow, waveAt } from '@/lib/village/neighbours-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('village-unavailable', 503)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const to = body?.to
  if (!isPublicId(to)) return err('bad-request')
  const secret = req.cookies.get(RACE_COOKIE)?.value
  if (!isPlayerSecret(secret)) return err('no-pet', 401)
  try {
    const visitor = visitorKey(clientIp(req))
    const hits = await hitRateLimit(getRedis(), `village:wave:${visitor}`, 120, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const from = await publicIdOf(secret)
    if (from === to) return err('bad-request')
    if (!(await peekTama(from))) return err('no-pet', 401)
    if (!(await neighboursNow(from)).some((n) => n.id === to)) return err('not-here', 404)
    return NextResponse.json({ added: await waveAt(from, to, visitor) })
  } catch (e) {
    console.error('[village/wave] failed', e instanceof Error ? e.message : e)
    return err('village-unavailable', 503)
  }
}
