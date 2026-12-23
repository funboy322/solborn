/**
 * /api/tama — the player's own pet as a tamagotchi, for the player in the
 * race cookie (the same pet the race shows).
 *
 *   GET                                   → { pet }  (hatches it, pays the daily gift)
 *   POST { action: 'feed' | 'sleep' | 'wake' }
 *   POST { action: 'game', score }        → { pet, earned }
 *   errors: { error: 'tama-unavailable' | 'rate-limited' | 'bad-action'
 *             | 'asleep' | 'no-snacks' | 'full' | 'too-tired' | 'awake' | 'rested' }
 *
 * The game score comes from the browser and can't be trusted, so it only
 * moves joy and pays at most GAME_SNACKS_PER_DAY snacks a day.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { hitRateLimit } from '@/lib/rate-limit'
import { playerName } from '@/lib/race'
import { playerStats, publicIdOf } from '@/lib/race-store'
import { playerSecret, setPlayerCookie } from '@/lib/race-cookie'
import { playerPet } from '@/lib/pet/player-pet'
import { openTama, tamaAction, type TamaState } from '@/lib/pet/tama-store'
import { hearts, isAsleep, tamaMood, tamaMoodText, type TamaAction } from '@/lib/pet/tama'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ACTIONS: TamaAction[] = ['feed', 'sleep', 'wake', 'game']

async function petView(player: string, state: TamaState, now: number) {
  const stats = await playerStats(player)
  const pet = playerPet(player, { won: stats.won, firstAt: stats.firstAt ?? now, careDays: state.careDays }, now)
  const n = state.needs
  return {
    publicId: player,
    name: playerName(player),
    stage: pet.stage,
    variant: pet.variant,
    stageText: pet.stageText,
    mood: tamaMood(n, now),
    moodText: tamaMoodText(n, now),
    hearts: { food: hearts(n.food), joy: hearts(n.joy), energy: hearts(n.energy) },
    asleep: isAsleep(n, now),
    sleepUntil: n.sleepUntil,
    snacks: state.snacks,
    streak: state.streak,
    careDays: state.careDays,
    gift: state.gift,
    gameSnacksLeft: state.gameSnacksLeft,
    coinSnacksLeft: state.coinSnacksLeft,
    racesWon: stats.won,
  }
}

function withCookie(body: unknown, secret: string, fresh: boolean, status = 200) {
  const res = NextResponse.json(body, { status })
  if (fresh) setPlayerCookie(res, secret)
  return res
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return NextResponse.json({ error: 'tama-unavailable' }, { status: 503 })
  const { secret, fresh } = playerSecret(req)
  const player = await publicIdOf(secret)
  const now = Date.now()
  try {
    const state = await openTama(player, now)
    return withCookie({ pet: await petView(player, state, now) }, secret, fresh)
  } catch (e) {
    console.error('[tama] open failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'tama-unavailable' }, { status: 503 })
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return NextResponse.json({ error: 'tama-unavailable' }, { status: 503 })
  const body = (await req.json().catch(() => null)) as { action?: unknown; score?: unknown } | null
  const action = ACTIONS.find((a) => a === body?.action)
  if (!action) return NextResponse.json({ error: 'bad-action' }, { status: 400 })
  const { secret, fresh } = playerSecret(req)
  const player = await publicIdOf(secret)
  const now = Date.now()
  try {
    const hits = await hitRateLimit(getRedis(), `tama:act:${player}`, 120, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const r = await tamaAction(player, action, typeof body?.score === 'number' ? body.score : undefined, now)
    if (!r.ok) return withCookie({ error: r.error }, secret, fresh, 409)
    return withCookie({ pet: await petView(player, r.state, now), earned: r.earned }, secret, fresh)
  } catch (e) {
    console.error('[tama] action failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'tama-unavailable' }, { status: 503 })
  }
}
