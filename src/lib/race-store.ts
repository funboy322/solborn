/**
 * Redis side of the race game.
 *
 *   race:round:<id>             → RaceRound JSON (3 days)
 *   race:build-lock:<id>        → held while one request builds the round (90 s)
 *   race:pick:<player>:<pair>   → RacePick JSON (60 days)
 *   race:picks:<player>         → zset of the player's pair ids by pick time
 *   race:stats:<player>         → hash won / lost / tied
 *   race:board                  → zset of players by races won
 *   race:due                    → zset "<player>|<pair>" by the time the race ends
 *   race:tick-lock              → one settle pass at a time (4 min)
 *
 * Players are anonymous: a random secret in a cookie, and a public id that is
 * the first 16 hex characters of its SHA-256. Only the public id is stored.
 */

import { getRedis } from '@/lib/redis'
import {
  PAIRS_PER_ROUND,
  RACE_HOURS,
  makePairs,
  outcomeOf,
  roundIdAt,
  roundOfPair,
  roundWindow,
  type Outcome,
  type PlayerStats,
  type RacePick,
  type RaceRound,
  type Side,
} from '@/lib/race'
import { readCoinStatsFresh } from '@/lib/pump/coin-stats-server'
import { RACE_SNACKS } from '@/lib/pet/tama'
import { findRaceCandidates } from '@/lib/pump/race-candidates'

const HOUR = 60 * 60 * 1000
const ROUND_TTL = 3 * 24 * 60 * 60
const PICK_TTL = 60 * 24 * 60 * 60
/** A round that found no pairs is retried after this long. */
const EMPTY_ROUND_TTL = 5 * 60
const HISTORY_KEEP = 200
const BOARD_KEY = 'race:board'
const DUE_KEY = 'race:due'

const roundKey = (id: number) => `race:round:${id}`
const pickKey = (player: string, pair: string) => `race:pick:${player}:${pair}`
const picksKey = (player: string) => `race:picks:${player}`
const statsKey = (player: string) => `race:stats:${player}`

export async function publicIdOf(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`solborn-race:${secret}`))
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function newPlayerSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function getRound(id: number): Promise<RaceRound | null> {
  return (await getRedis().get<RaceRound>(roundKey(id))) ?? null
}

/**
 * This round, building it if nobody has yet. Returns null while another
 * request holds the build lock; a round with no pairs means pump.fun had
 * nothing fit to race (it is tried again after five minutes).
 */
export async function currentRound(now = Date.now()): Promise<RaceRound | null> {
  const id = roundIdAt(now)
  const existing = await getRound(id)
  if (existing) return existing
  const redis = getRedis()
  const lock = await redis.set(`race:build-lock:${id}`, '1', { nx: true, ex: 90 })
  if (lock !== 'OK') return null
  try {
    const candidates = await findRaceCandidates()
    const pairs = makePairs(candidates, id, PAIRS_PER_ROUND, () => Math.random() < 0.5)
    const round: RaceRound = { id, ...roundWindow(id), pairs }
    await redis.set(roundKey(id), round, { ex: pairs.length > 0 ? ROUND_TTL : EMPTY_ROUND_TTL })
    return round
  } catch (e) {
    console.error('[race] round build failed', e instanceof Error ? e.message : e)
    const empty: RaceRound = { id, ...roundWindow(id), pairs: [] }
    // Stored briefly so every page load doesn't retry Helius while it's failing.
    await redis.set(roundKey(id), empty, { ex: EMPTY_ROUND_TTL }).catch(() => {})
    return empty
  } finally {
    await redis.del(`race:build-lock:${id}`).catch(() => {})
  }
}

export type PickError = 'race-closed' | 'race-unknown-pair' | 'race-already-picked' | 'race-read-failed'

export async function hasPlayed(player: string): Promise<boolean> {
  return (await getRedis().exists(picksKey(player))) > 0
}

/** Records a pick with both coins' progress read now. */
export async function placePick(
  player: string,
  pair: string,
  side: Side,
  now = Date.now(),
): Promise<{ pick: RacePick } | { error: PickError }> {
  const roundId = roundOfPair(pair)
  if (roundId === null || roundId !== roundIdAt(now)) return { error: 'race-closed' }
  const round = await getRound(roundId)
  const found = round?.pairs.find((p) => p.id === pair)
  if (!round || !found) return { error: 'race-unknown-pair' }
  if (now >= round.closesAt) return { error: 'race-closed' }

  const redis = getRedis()
  if (await redis.exists(pickKey(player, pair))) return { error: 'race-already-picked' }

  let stats
  try {
    stats = await readCoinStatsFresh([found.a.mint, found.b.mint])
  } catch {
    return { error: 'race-read-failed' }
  }
  const a = stats.get(found.a.mint)
  const b = stats.get(found.b.mint)
  if (!a || !b) return { error: 'race-read-failed' }
  if (a.graduated || b.graduated) return { error: 'race-closed' }

  const pick: RacePick = {
    pairId: pair,
    side,
    a: found.a,
    b: found.b,
    pickedAt: now,
    endsAt: now + RACE_HOURS * HOUR,
    startA: a.progressPct,
    startB: b.progressPct,
  }
  const set = await redis.set(pickKey(player, pair), pick, { nx: true, ex: PICK_TTL })
  if (set !== 'OK') return { error: 'race-already-picked' }
  const tx = redis.pipeline()
  tx.zadd(picksKey(player), { score: now, member: pair })
  tx.zremrangebyrank(picksKey(player), 0, -HISTORY_KEEP - 1)
  tx.zadd(DUE_KEY, { score: pick.endsAt, member: `${player}|${pair}` })
  tx.hsetnx(statsKey(player), 'firstAt', now)
  await tx.exec()
  return { pick }
}

/** The player's newest picks, newest first. */
export async function recentPicks(player: string, count = 20): Promise<RacePick[]> {
  const redis = getRedis()
  const pairs = await redis.zrange<string[]>(picksKey(player), 0, count - 1, { rev: true })
  if (!pairs.length) return []
  const p = redis.pipeline()
  for (const pair of pairs) p.get<RacePick>(pickKey(player, pair))
  const picks = await p.exec<(RacePick | null)[]>()
  return picks.filter((x): x is RacePick => Boolean(x))
}

export async function playerStats(player: string): Promise<PlayerStats> {
  const h = await getRedis().hgetall<Record<string, number | string>>(statsKey(player))
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
  const stats: PlayerStats = { won: n(h?.won), lost: n(h?.lost), tied: n(h?.tied) }
  if (n(h?.firstAt) > 0) stats.firstAt = n(h?.firstAt)
  if (n(h?.fedAt) > 0) stats.fedAt = n(h?.fedAt)
  return stats
}

export async function topPlayers(count = 10): Promise<{ player: string; won: number }[]> {
  const raw = await getRedis().zrange<(string | number)[]>(BOARD_KEY, 0, count - 1, { rev: true, withScores: true })
  const out: { player: string; won: number }[] = []
  for (let i = 0; i + 1 < raw.length; i += 2) out.push({ player: String(raw[i]), won: Number(raw[i + 1]) })
  return out
}

/**
 * Settles picks whose race has ended. `only` limits it to one player's
 * picks (the page does this on load); without it, the oldest due picks go
 * first. A pick counts once: whoever removes it from race:due records it.
 */
export async function settleDue(now = Date.now(), only?: { player: string; picks: RacePick[] }): Promise<number> {
  const redis = getRedis()
  let due: { player: string; pick: RacePick }[]
  if (only) {
    due = only.picks.filter((p) => !p.outcome && p.endsAt <= now).map((pick) => ({ player: only.player, pick }))
  } else {
    const members = await redis.zrange<string[]>(DUE_KEY, 0, now, { byScore: true, offset: 0, count: 200 })
    if (!members.length) return 0
    const p = redis.pipeline()
    const keys = members.map((m) => m.split('|'))
    for (const [player, pair] of keys) p.get<RacePick>(pickKey(player, pair))
    const picks = await p.exec<(RacePick | null)[]>()
    due = []
    picks.forEach((pick, i) => {
      if (pick && !pick.outcome) due.push({ player: keys[i][0], pick })
      else redis.zrem(DUE_KEY, members[i]).catch(() => {})
    })
  }
  if (!due.length) return 0

  const progress = await readCoinStatsFresh(due.flatMap(({ pick }) => [pick.a.mint, pick.b.mint]))
  let settled = 0
  for (const { player, pick } of due) {
    const a = progress.get(pick.a.mint)
    const b = progress.get(pick.b.mint)
    if (!a || !b) continue // try again on the next pass
    const claimed = await redis.zrem(DUE_KEY, `${player}|${pick.pairId}`)
    if (claimed !== 1) continue
    const outcome: Outcome = outcomeOf(pick.side, pick.startA, pick.startB, a.progressPct, b.progressPct)
    const done: RacePick = { ...pick, endA: a.progressPct, endB: b.progressPct, settledAt: now, outcome }
    const tx = redis.pipeline()
    tx.set(pickKey(player, pick.pairId), done, { ex: PICK_TTL })
    tx.hincrby(statsKey(player), outcome, 1)
    if (outcome !== 'lost') {
      tx.hset(statsKey(player), { fedAt: now })
      // Snacks for the player's pet on /pet (tama-store.ts caps them on read).
      tx.hincrby(`tama:${player}`, 'snacks', RACE_SNACKS)
    }
    if (outcome === 'won') tx.zincrby(BOARD_KEY, 1, player)
    await tx.exec()
    if (only) {
      const i = only.picks.indexOf(pick)
      if (i >= 0) only.picks[i] = done
    }
    settled++
  }
  return settled
}

/** One cron pass: build this round if needed, settle what is due. Skips when another pass holds the lock. */
export async function tick(now = Date.now()): Promise<{ ran: boolean; settled: number; pairs: number }> {
  const redis = getRedis()
  const lock = await redis.set('race:tick-lock', '1', { nx: true, ex: 240 })
  if (lock !== 'OK') return { ran: false, settled: 0, pairs: 0 }
  const round = await currentRound(now)
  const settled = await settleDue(now)
  return { ran: true, settled, pairs: round?.pairs.length ?? 0 }
}
