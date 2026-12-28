/**
 * The level for a coin's chart run, built from its candles on GeckoTerminal.
 * Server only. Kept in Redis: fresh for ten minutes, and the last good one for
 * a day, because the candle API has a small shared limit. With no candles at
 * all the coin gets practice hills, and says why.
 */

import { SBORN_TOKEN_ADDRESS } from '@/lib/sborn'
import { HOUSE_SLUG } from '@/lib/house-coin'
import { isMintAddress } from '@/lib/mint-address'
import { petVariant } from '@/lib/pet/state'
import { getProductMirror, getRedis } from '@/lib/redis'
import { MIN_CANDLES, buildLevel, cleanCandles, practiceCandles, type Block, type Candle } from './level'

const API = 'https://api.geckoterminal.com/api/v2/networks/solana'
const FRESH_MS = 10 * 60 * 1000
const KEEP_S = 24 * 60 * 60
/** One refresh at a time per coin, and a pause after a failed one. */
const RETRY_S = 60
const TIMEOUT_MS = 6000

export interface Chart {
  level: Block[]
  /** False for practice hills. */
  real: boolean
  /** Hours the candles cover. */
  hours: number
  /** Why the hills are made up: too few trades, or the prices couldn't be read just now. */
  why?: 'few' | 'busy'
}

interface Stored extends Chart {
  at: number
  pool: string
}

async function gecko(path: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`geckoterminal ${res.status}`)
  return res.json()
}

interface PoolRow {
  attributes?: { address?: unknown; reserve_in_usd?: unknown }
  relationships?: { base_token?: { data?: { id?: unknown } } }
}

/** The deepest pool that trades this coin (not one that uses it as money). */
async function findPool(mint: string): Promise<string | null> {
  const body = (await gecko(`/tokens/${mint}/pools`)) as { data?: PoolRow[] }
  const own = (Array.isArray(body.data) ? body.data : [])
    .filter((p) => p.relationships?.base_token?.data?.id === `solana_${mint}` && isMintAddress(p.attributes?.address))
    .sort((a, b) => Number(b.attributes?.reserve_in_usd ?? 0) - Number(a.attributes?.reserve_in_usd ?? 0))
  return (own[0]?.attributes?.address as string | undefined) ?? null
}

async function candlesOf(pool: string, frame: string): Promise<Candle[]> {
  const body = (await gecko(`/pools/${pool}/ohlcv/${frame}`)) as { data?: { attributes?: { ohlcv_list?: unknown } } }
  return cleanCandles(body.data?.attributes?.ohlcv_list)
}

/** A day of five-minute candles; for a quiet coin, a week of hours. */
async function readChart(mint: string, knownPool: string | null): Promise<Stored | null> {
  const pool = knownPool ?? (await findPool(mint))
  if (!pool) return null
  const dayAgo = Date.now() / 1000 - 24 * 60 * 60
  let step = 300
  let candles = (await candlesOf(pool, 'minute?aggregate=5&limit=288')).filter((c) => c[0] >= dayAgo)
  if (candles.length < MIN_CANDLES * 2) {
    const week = await candlesOf(pool, 'hour?aggregate=1&limit=168')
    if (week.length >= MIN_CANDLES) {
      candles = week
      step = 3600
    }
  }
  const level = buildLevel(candles, step)
  if (!level) return null
  const hours = Math.max(1, Math.round((candles[candles.length - 1][0] + step - candles[0][0]) / 3600))
  return { level, real: true, hours, at: Date.now(), pool }
}

const practice = (slug: string, why: 'few' | 'busy'): Chart => ({
  level: buildLevel(practiceCandles(petVariant(slug) + 1), 60)!,
  real: false,
  hours: 0,
  why,
})

export async function chartFor(slug: string): Promise<Chart> {
  const redis = getRedis()
  const key = `run:chart:${slug}`
  const old = await redis.get<Stored>(key).catch(() => null)
  const last: Chart | null = old ? { level: old.level, real: old.real, hours: old.hours } : null
  if (old && last && Date.now() - old.at < FRESH_MS) return last
  try {
    const mint = slug === HOUSE_SLUG ? SBORN_TOKEN_ADDRESS : (await getProductMirror(slug))?.project?.memecoinBrief?.contractAddress
    if (!isMintAddress(mint)) return practice(slug, 'few')
    if ((await redis.set(`run:try:${slug}`, 1, { nx: true, ex: RETRY_S })) !== 'OK') return last ?? practice(slug, 'busy')
    // A coin that graduates moves to a new pool, so the pool is looked up again whenever the old one goes quiet.
    let next = await readChart(mint, old?.pool ?? null)
    if (!next && old?.pool) next = await readChart(mint, null)
    if (!next) return last ?? practice(slug, 'few')
    await redis.set(key, next, { ex: KEEP_S })
    return { level: next.level, real: next.real, hours: next.hours }
  } catch (e) {
    console.warn('[run] chart failed', slug, e instanceof Error ? e.message : e)
    return last ?? practice(slug, 'busy')
  }
}
