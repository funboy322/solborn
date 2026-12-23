/** The race player's cookie: a random secret; the public id is derived from it. */

import type { NextRequest, NextResponse } from 'next/server'
import { isPlayerSecret } from '@/lib/race'
import { newPlayerSecret } from '@/lib/race-store'

export const RACE_COOKIE = 'sb_race'

/** The player's secret, and whether it is new and must be set on the response. */
export function playerSecret(req: NextRequest): { secret: string; fresh: boolean } {
  const v = req.cookies.get(RACE_COOKIE)?.value
  return isPlayerSecret(v) ? { secret: v, fresh: false } : { secret: newPlayerSecret(), fresh: true }
}

export function setPlayerCookie(res: NextResponse, secret: string): void {
  res.cookies.set(RACE_COOKIE, secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 365 * 24 * 60 * 60,
  })
}
