/**
 * /api/race — everything the race page shows, for the player in the cookie.
 *
 *   GET → { now, round, picks, me, board }
 *   errors: { error: 'race-unavailable' } (no Redis)
 *
 * Gives a new visitor a player cookie. Settles this player's finished races
 * on the way, so results show even if the cron pass hasn't run yet.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isRedisConfigured } from '@/lib/redis'
import { playerName, type RacePick } from '@/lib/race'
import { playerPet } from '@/lib/pet/player-pet'
import { peekTama } from '@/lib/pet/tama-store'
import { hearts, tamaMood, tamaMoodText } from '@/lib/pet/tama'
import { currentRound, playerStats, publicIdOf, recentPicks, settleDue, topPlayers } from '@/lib/race-store'
import { getCoinStatsBatch } from '@/lib/pump/coin-stats-server'
import { playerSecret, setPlayerCookie } from '@/lib/race-cookie'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return NextResponse.json({ error: 'race-unavailable' }, { status: 503 })
  const { secret, fresh } = playerSecret(req)
  const player = await publicIdOf(secret)
  const now = Date.now()

  try {
    const [round, picks, board] = await Promise.all([currentRound(now), recentPicks(player), topPlayers()])
    await settleDue(now, { player, picks }).catch((e) =>
      console.error('[race] settle on load failed', e instanceof Error ? e.message : e),
    )
    const [stats, tama] = await Promise.all([playerStats(player), peekTama(player, now)])
    // Players from before the pet existed: they hatched with their oldest call on record.
    if (!stats.firstAt && picks.length) stats.firstAt = Math.min(...picks.map((p) => p.pickedAt))

    const liveMints = [
      ...(round?.pairs.flatMap((p) => [p.a.mint, p.b.mint]) ?? []),
      ...picks.filter((p) => !p.outcome).flatMap((p) => [p.a.mint, p.b.mint]),
    ]
    const live = await getCoinStatsBatch(liveMints)
    const progress = (mint: string) => live[mint]?.progressPct ?? null
    const cap = (mint: string) => live[mint]?.marketCapSol ?? null
    const picked = new Map(picks.map((p) => [p.pairId, p]))

    const res = NextResponse.json({
      now,
      round: round && {
        id: round.id,
        closesAt: round.closesAt,
        pairs: round.pairs.map((p) => ({
          id: p.id,
          a: { ...p.a, progressPct: progress(p.a.mint), marketCapSol: cap(p.a.mint) },
          b: { ...p.b, progressPct: progress(p.b.mint), marketCapSol: cap(p.b.mint) },
          picked: picked.get(p.id)?.side ?? null,
        })),
      },
      picks: picks.map((p: RacePick) =>
        p.outcome ? p : { ...p, nowA: progress(p.a.mint), nowB: progress(p.b.mint) },
      ),
      me: {
        publicId: player,
        name: playerName(player),
        ...stats,
        pet: (() => {
          const pet = playerPet(player, { ...stats, careDays: tama?.careDays }, now)
          if (!tama || pet.stage === 0) return pet
          return { ...pet, mood: tamaMood(tama.needs, now), fed: hearts(tama.needs.food), moodText: tamaMoodText(tama.needs, now) }
        })(),
        hasTama: Boolean(tama),
      },
      board: board.map((b) => ({ publicId: b.player, name: playerName(b.player), won: b.won })),
    })
    if (fresh) setPlayerCookie(res, secret)
    return res
  } catch (e) {
    console.error('[race] load failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'race-unavailable' }, { status: 503 })
  }
}
