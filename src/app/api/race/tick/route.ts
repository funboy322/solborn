/**
 * /api/race/tick — one pass of the race cron: builds the current round if
 * nobody has, settles races that have ended. The Worker's scheduled handler
 * (custom-worker.ts) calls it every five minutes. It also looks at the village,
 * so a hatch or a graduation is noted when it happens, not at the next visit,
 * gets the chart for the run of the day ready and lets the weekly bear in.
 *
 *   POST → { ran, settled, pairs }
 *
 * Open to anyone: a pass only does what the cron would do anyway, and a
 * Redis lock lets one run per four minutes, so calling it costs nothing extra.
 */

import { NextResponse } from 'next/server'
import { isRedisConfigured } from '@/lib/redis'
import { tick } from '@/lib/race-store'
import { readyCharts } from '@/lib/run/daily-server'
import { ensureBear } from '@/lib/village/bear-store'
import { villageSnapshot } from '@/lib/village/snapshot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST() {
  if (!isRedisConfigured()) return NextResponse.json({ error: 'race-unavailable' }, { status: 503 })
  await villageSnapshot().catch((e) => console.error('[village] tick failed', e instanceof Error ? e.message : e))
  await readyCharts().catch((e) => console.error('[run/daily] tick failed', e instanceof Error ? e.message : e))
  await ensureBear().catch((e) => console.error('[bear] tick failed', e instanceof Error ? e.message : e))
  try {
    return NextResponse.json(await tick())
  } catch (e) {
    console.error('[race] tick failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'race-tick-failed' }, { status: 500 })
  }
}
