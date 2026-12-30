/**
 * /api/village/bear — the weekly bear, as the player in the race cookie sees it.
 *
 *   GET → BearView
 *   errors: 'bear-unavailable'
 *
 * It is hit by runs of the day (/api/run/daily), and its ears are taken through
 * /api/village/me.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isPlayerSecret } from '@/lib/race'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { publicIdOf } from '@/lib/race-store'
import { isRedisConfigured } from '@/lib/redis'
import { bearView } from '@/lib/village/bear-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return NextResponse.json({ error: 'bear-unavailable' }, { status: 503 })
  try {
    const secret = req.cookies.get(RACE_COOKIE)?.value
    return NextResponse.json(await bearView(isPlayerSecret(secret) ? await publicIdOf(secret) : null))
  } catch (e) {
    console.error('[bear] read failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'bear-unavailable' }, { status: 503 })
  }
}
