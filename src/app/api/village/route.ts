/**
 * /api/village — every coin's house, for the village game.
 *
 *   GET → { coins: VillageCoin[], readAt, traces: slug → { guests, flowers },
 *           neighbours: Neighbour[],  other players' pets, without your own
 *           bear: BearBrief | null }   the weekly bear
 *
 * The houses are cached for a minute; today's traces are read fresh.
 */

import { NextRequest, NextResponse } from 'next/server'
import { villageSnapshot } from '@/lib/village/snapshot'
import { bearBrief } from '@/lib/village/bear-store'
import { tracesToday } from '@/lib/village/guests'
import { neighboursNow } from '@/lib/village/neighbours-store'
import { dayOf } from '@/lib/pet/state'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { isPlayerSecret } from '@/lib/race'
import { publicIdOf } from '@/lib/race-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const secret = req.cookies.get(RACE_COOKIE)?.value
    const self = isPlayerSecret(secret) ? await publicIdOf(secret) : null
    const [snap, traces, neighbours, bear] = await Promise.all([
      villageSnapshot(),
      tracesToday(dayOf(Date.now())),
      neighboursNow(self),
      bearBrief().catch(() => null),
    ])
    return NextResponse.json({ ...snap, traces, neighbours, bear })
  } catch (e) {
    console.error('[village] snapshot failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'village-unavailable' }, { status: 503 })
  }
}
