/**
 * /api/village — every coin's house, for the village game.
 *
 *   GET → { coins: VillageCoin[], readAt }
 */

import { NextResponse } from 'next/server'
import { villageSnapshot } from '@/lib/village/snapshot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return NextResponse.json(await villageSnapshot())
  } catch (e) {
    console.error('[village] snapshot failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'village-unavailable' }, { status: 503 })
  }
}
