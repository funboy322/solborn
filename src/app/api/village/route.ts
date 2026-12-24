/**
 * /api/village — every coin's house, for the village game.
 *
 *   GET → { coins: VillageCoin[], readAt, traces: slug → { guests, flowers } }
 *
 * The houses are cached for a minute; today's traces are read fresh.
 */

import { NextResponse } from 'next/server'
import { villageSnapshot } from '@/lib/village/snapshot'
import { tracesToday } from '@/lib/village/guests'
import { dayOf } from '@/lib/pet/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const [snap, traces] = await Promise.all([villageSnapshot(), tracesToday(dayOf(Date.now()))])
    return NextResponse.json({ ...snap, traces })
  } catch (e) {
    console.error('[village] snapshot failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'village-unavailable' }, { status: 503 })
  }
}
