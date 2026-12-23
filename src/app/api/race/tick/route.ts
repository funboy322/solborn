/**
 * /api/race/tick — one pass of the race cron: builds the current round if
 * nobody has, settles races that have ended. The Worker's scheduled handler
 * (custom-worker.ts) calls it every five minutes.
 *
 *   POST → { ran, settled, pairs }
 *
 * Open to anyone: a pass only does what the cron would do anyway, and a
 * Redis lock lets one run per four minutes, so calling it costs nothing extra.
 */

import { NextResponse } from 'next/server'
import { isRedisConfigured } from '@/lib/redis'
import { tick } from '@/lib/race-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST() {
  if (!isRedisConfigured()) return NextResponse.json({ error: 'race-unavailable' }, { status: 503 })
  try {
    return NextResponse.json(await tick())
  } catch (e) {
    console.error('[race] tick failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'race-tick-failed' }, { status: 500 })
  }
}
