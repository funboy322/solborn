/**
 * Run of the day on the server: picks the coin, builds its chart from the
 * trades on Solana, plays every run again before it counts, and keeps the
 * board. Redis, per UTC day:
 *
 *   run:day2:<day>         the chart
 *   run:day2:board:<day>   sorted set of players
 *   run:day2:pets:<day>    hash player → how they looked and what they ran
 *   run:day2:logs:<day>    hash player → their button presses, for the ghosts
 *   run:day:from:<day>:<guest>   the players one connection brought
 *
 * Runs under the first, easier rules are under run:day without the 2.
 *
 * Scores are played again here, so a made-up number can't get on the board.
 * A program that plays well still can: the board pays nothing.
 */

import { PublicKey } from '@solana/web3.js'
import { bondingCurvePda, canonicalPumpPoolPda } from '@pump-fun/pump-sdk'
import { SBORN_TOKEN_ADDRESS } from '@/lib/sborn'
import { HOUSE_SLUG } from '@/lib/house-coin'
import { isMintAddress } from '@/lib/mint-address'
import { playerPet } from '@/lib/pet/player-pet'
import { dayOf } from '@/lib/pet/state'
import type { PetStage } from '@/lib/pet/sprite'
import { peekTama } from '@/lib/pet/tama-store'
import { heliusRpcUrl } from '@/lib/pump/server-rpc'
import { playerName } from '@/lib/race'
import { playerStats } from '@/lib/race-store'
import { getProductMirror, getRedis } from '@/lib/redis'
import { hitOf, weekOf, type BearHit } from '@/lib/village/bear'
import { hitBear } from '@/lib/village/bear-store'
import { guestId } from '@/lib/village/guests'
import { loadVillagePlayer } from '@/lib/village/player-store'
import { villageSnapshot } from '@/lib/village/snapshot'
import { BOARD_SIZE, pickGhosts, rankScore, type DailyBoard, type DailyChart, type Ghost, type Runner } from './daily'
import { buildLevel, cleanCandles } from './level'
import { replay, type RunScore } from './replay'
import { levelFrom, readEnough, tradeOf, type Trade } from './tape'

const DAY_S = 24 * 60 * 60
const KEEP_S = 8 * DAY_S
const LOGS_S = 2 * DAY_S
const TIMEOUT_MS = 8000
/** Pauses before asking again when told to slow down: the key is shared with the rest of the site. */
const SLOW_DOWN_MS = [1000, 2000, 4000]
/** The day's chart ends an hour before the day, so it is ready when the day starts. */
const HEAD_S = 60 * 60
const PAGES = 12
const PAGE = 100
/** Coins looked at before giving up on ours. */
const TRIES = 6
/** One pass at a time, and a pause after one that didn't make a chart. */
const RETRY_S = 120
/** Pets one connection can put on a day's board: a family, not a crowd of cookies. */
const PETS_PER_CONNECTION = 3

/** The day the harder rules came in. Boards from before it stay as they were. */
const HARDER_SINCE = 20817
const root = (day: number) => (day >= HARDER_SINCE ? 'run:day2' : 'run:day')
const chartKey = (day: number) => `${root(day)}:${day}`
const boardKey = (day: number) => `${root(day)}:board:${day}`
const petsKey = (day: number) => `${root(day)}:pets:${day}`
const logsKey = (day: number) => `${root(day)}:logs:${day}`

/** Exported for tests. Coinbase refuses a request without a User-Agent, and Workers don't send one. */
export async function getJson(url: string, pauses: readonly number[] = SLOW_DOWN_MS): Promise<unknown> {
  const ask = () => fetch(url, { headers: { accept: 'application/json', 'user-agent': 'chart-reader/1.0' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  let res = await ask()
  for (const ms of pauses) {
    if (res.status !== 429) break
    await res.body?.cancel()
    await new Promise((r) => setTimeout(r, ms))
    res = await ask()
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`)
  return res.json()
}

/** The coin's trades before `end`, back as far as a run needs. Throws when Helius can't be read. */
async function tradesOf(mint: string, graduated: boolean, end: number): Promise<Trade[]> {
  const key = heliusRpcUrl()?.match(/api-key=([^&]+)/)?.[1]
  if (!key) throw new Error('no Helius key')
  const coin = new PublicKey(mint)
  const market = (graduated ? canonicalPumpPoolPda(coin) : bondingCurvePda(coin)).toBase58()
  const trades: Trade[] = []
  let before = ''
  for (let page = 0; page < PAGES; page++) {
    const txs = await getJson(`https://api-mainnet.helius-rpc.com/v0/addresses/${market}/transactions?api-key=${key}&limit=${PAGE}${before}`)
    if (!Array.isArray(txs) || txs.length === 0) break
    for (const tx of txs) {
      const t = tradeOf(tx, mint, market)
      if (t && t.at < end) trades.push(t)
    }
    const last = txs[txs.length - 1] as { signature?: unknown; timestamp?: unknown }
    if (typeof last.signature !== 'string' || typeof last.timestamp !== 'number' || readEnough(trades, last.timestamp, end)) break
    before = `&before=${last.signature}`
  }
  return trades
}

/** SOL itself, from Coinbase: the chart for a day when no coin here traded enough. */
async function solChart(day: number, end: number): Promise<DailyChart | null> {
  const iso = (s: number) => new Date(s * 1000).toISOString()
  const raw = await getJson(`https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=300&start=${iso(end - DAY_S)}&end=${iso(end)}`)
  // Coinbase sends time, low, high, open, close, volume.
  const candles = cleanCandles(Array.isArray(raw) ? raw.map((c) => (Array.isArray(c) ? [c[0], c[3], c[2], c[1], c[4], c[5]] : c)) : [])
  const level = buildLevel(candles, 300)
  return level && { day, slug: null, ticker: 'SOL', level, hours: 24 }
}

/** Today's coin: the ones with a pet take turns, and the first with enough trades gets the day. */
async function makeChart(day: number, lastChance: boolean): Promise<DailyChart | null> {
  const end = day * DAY_S - HEAD_S
  const coins = (await villageSnapshot()).coins.filter((c) => c.stage > 0).sort((a, b) => (a.slug < b.slug ? -1 : 1))
  let failed = false
  for (let i = 0; i < Math.min(TRIES, coins.length); i++) {
    const c = coins[(day + i) % coins.length]
    try {
      const mint = c.slug === HOUSE_SLUG ? SBORN_TOKEN_ADDRESS : (await getProductMirror(c.slug))?.project?.memecoinBrief?.contractAddress
      if (!isMintAddress(mint)) continue
      const made = levelFrom(await tradesOf(mint, c.stage === 5, end), end)
      if (made) return { day, slug: c.slug, ticker: c.ticker, ...made }
    } catch (e) {
      failed = true
      console.warn('[run/daily] no trades for', c.slug, e instanceof Error ? e.message : e)
    }
  }
  // A coin that couldn't be read may be readable in a minute. Wait for it while there is time.
  return failed && !lastChance ? null : solChart(day, end)
}

/** The day's chart, made now if nobody has yet. Null when it can't be made or somebody is on it. */
export async function dailyChart(day: number, now = Date.now()): Promise<DailyChart | null> {
  const redis = getRedis()
  const kept = await redis.get<DailyChart>(chartKey(day))
  if (kept) return kept
  if ((await redis.set(`run:day:lock:${day}`, 1, { nx: true, ex: RETRY_S })) !== 'OK') return null
  const chart = await makeChart(day, now / 1000 > day * DAY_S - HEAD_S / 4)
  if (!chart) return null
  // First one wins: runs already on the board belong to that chart.
  await redis.set(chartKey(day), chart, { nx: true, ex: KEEP_S })
  return (await redis.get<DailyChart>(chartKey(day))) ?? chart
}

/** For the cron: today's chart, and tomorrow's once the last hour of the day begins. */
export async function readyCharts(now = Date.now()): Promise<void> {
  const day = dayOf(now)
  await dailyChart(day, now)
  if (dayOf(now + HEAD_S * 1000 - 60_000) > day) await dailyChart(day + 1, now)
}

interface Saved {
  stage: PetStage
  variant: number
  hat: string | null
  candles: number
  acorns: number
  x: number
}

function cleanSaved(raw: unknown): Saved | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Saved>
  if (typeof r.stage !== 'number' || typeof r.variant !== 'number' || typeof r.candles !== 'number') return null
  return {
    stage: Math.min(5, Math.max(1, r.stage)) as PetStage,
    variant: r.variant,
    hat: typeof r.hat === 'string' ? r.hat : null,
    candles: r.candles,
    acorns: typeof r.acorns === 'number' ? r.acorns : 0,
    x: typeof r.x === 'number' ? r.x : 0,
  }
}

/** The board as this player sees it. `rival` sent them a challenge link. */
export async function dailyBoard(day: number, id: string | null, rival: string | null = null): Promise<DailyBoard & { rival: Runner | null }> {
  const redis = getRedis()
  const [count, mineAt, rivalAt] = await Promise.all([
    redis.zcard(boardKey(day)),
    id ? redis.zrevrank(boardKey(day), id) : null,
    rival && rival !== id ? redis.zrevrank(boardKey(day), rival) : null,
  ])
  if (count === 0) return { runners: 0, top: [], me: null, next: null, ghosts: [], rival: null }
  const mine = mineAt ?? null
  const ghostAt = pickGhosts(count, mine, rivalAt ?? null)
  const nextAt = mine === null ? count - 1 : mine - 1
  const from = (a: number, b: number) => redis.zrange<string[]>(boardKey(day), a, b, { rev: true })
  const below = [...new Set([...ghostAt, ...(mine === null ? [] : [mine]), nextAt])].filter((r) => r >= BOARD_SIZE)
  const [first, ...rest] = await Promise.all([from(0, BOARD_SIZE - 1), ...below.map((r) => from(r, r))])
  const idAt = new Map(first.map((v, i): [number, string] => [i, v]))
  below.forEach((r, i) => rest[i][0] && idAt.set(r, rest[i][0]))
  const all = [...new Set(idAt.values())]
  const ghostIds = ghostAt.map((r) => idAt.get(r)).filter((v): v is string => Boolean(v))
  const [pets, logs] = await Promise.all([
    all.length ? redis.hmget<Record<string, unknown>>(petsKey(day), ...all) : null,
    ghostIds.length ? redis.hmget<Record<string, unknown>>(logsKey(day), ...ghostIds) : null,
  ])
  const runnerAt = (rank: number | null): Runner | null => {
    const who = rank === null ? undefined : idAt.get(rank)
    const s = who ? cleanSaved(pets?.[who]) : null
    return who && s ? { name: playerName(who), ...s, rank: rank! + 1, ...(who === id ? { you: true as const } : {}) } : null
  }
  const top = [...Array(Math.min(BOARD_SIZE, count)).keys()].map(runnerAt).filter((r): r is Runner => r !== null)
  const ghosts = ghostAt.flatMap((rank): Ghost[] => {
    const r = runnerAt(rank)
    const log = logs?.[idAt.get(rank) ?? '']
    return r && Array.isArray(log) ? [{ ...r, log: log as number[] }] : []
  })
  const next = runnerAt(nextAt >= 0 ? nextAt : null)
  return {
    runners: count,
    top,
    me: runnerAt(mine),
    next: next && { name: next.name, candles: next.candles },
    ghosts,
    rival: runnerAt(rivalAt ?? null),
  }
}

/** Who won a finished day, for the line under the board. */
export async function dailyWinner(day: number): Promise<{ name: string; candles: number } | null> {
  const redis = getRedis()
  const [id] = await redis.zrange<string[]>(boardKey(day), 0, 0, { rev: true })
  if (!id) return null
  const s = cleanSaved(await redis.hget(petsKey(day), id))
  return s && { name: playerName(id), candles: s.candles }
}

/** One player's run on a day, for the share card. */
export async function dailyRunOf(day: number, id: string): Promise<(Runner & { runners: number }) | null> {
  const redis = getRedis()
  const [raw, rank, runners] = await Promise.all([redis.hget(petsKey(day), id), redis.zrevrank(boardKey(day), id), redis.zcard(boardKey(day))])
  const s = cleanSaved(raw)
  return s && typeof rank === 'number' ? { name: playerName(id), ...s, rank: rank + 1, runners } : null
}

export type SaveResult = { ok: true; score: RunScore; record: boolean; bear?: BearHit } | { ok: false; error: 'no-chart' | 'no-pet' | 'too-many-pets' }

/** Plays the run again, puts it on the board when it beats the player's best, and takes the new candles off the weekly bear. */
export async function saveRun(day: number, id: string, visitor: string, log: number[], now = Date.now()): Promise<SaveResult> {
  const redis = getRedis()
  const chart = await redis.get<DailyChart>(chartKey(day))
  if (!chart) return { ok: false, error: 'no-chart' }
  const score = replay(chart.level, log)

  const rank = rankScore(score.candles, score.acorns, day, now)
  const before = Number((await redis.zscore(boardKey(day), id)) ?? 0)
  // Only candles and acorns make a better run; a repeat of the same one later in the day isn't.
  if (score.candles === 0 || Math.floor(rank) <= Math.floor(before)) return { ok: true, score, record: false }

  const tama = await peekTama(id, now)
  if (!tama) return { ok: false, error: 'no-pet' }
  const from = `run:day:from:${day}:${await guestId(visitor, day)}`
  await redis.sadd(from, id)
  const [together] = await Promise.all([redis.scard(from), redis.expire(from, LOGS_S)])
  if (together > PETS_PER_CONNECTION && before === 0) {
    await redis.srem(from, id)
    return { ok: false, error: 'too-many-pets' }
  }

  const [stats, p] = await Promise.all([playerStats(id), loadVillagePlayer(id, dayOf(now))])
  const pet = playerPet(id, { won: stats.won, firstAt: stats.firstAt ?? now, careDays: tama.careDays }, now)
  const saved: Saved = { stage: Math.max(1, pet.stage) as PetStage, variant: pet.variant, hat: p.hat, candles: score.candles, acorns: score.acorns, x: score.x }
  const tx = redis.multi()
  tx.zadd(boardKey(day), { gt: true }, { score: rank, member: id })
  tx.hset(petsKey(day), { [id]: saved })
  tx.hset(logsKey(day), { [id]: log })
  tx.expire(boardKey(day), KEEP_S)
  tx.expire(petsKey(day), KEEP_S)
  tx.expire(logsKey(day), LOGS_S)
  await tx.exec()
  // The run is on the board either way: a bear that can't be reached doesn't undo it.
  const hit = hitOf(Math.floor(before / 1000), score.candles)
  const bear = await hitBear(weekOf(day), id, hit, { stage: saved.stage, variant: saved.variant, hat: saved.hat }, now).catch((e) => {
    console.error('[bear] hit failed', e instanceof Error ? e.message : e)
    return undefined
  })
  return { ok: true, score, record: true, ...(bear ? { bear } : {}) }
}
