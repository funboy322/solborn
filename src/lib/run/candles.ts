/**
 * Reads a coin's candles from GeckoTerminal and turns them into a level. Runs
 * on the server and in the browser: the candle API limits calls by address, and
 * the server shares its address with many other sites, so when it is refused
 * the player's own browser asks instead.
 */

import { isMintAddress } from '@/lib/mint-address'
import { MIN_CANDLES, buildLevel, cleanCandles, type Block, type Candle } from './level'

const API = 'https://api.geckoterminal.com/api/v2/networks/solana'
const TIMEOUT_MS = 6000

export interface ReadChart {
  level: Block[]
  real: true
  /** Hours the candles cover. */
  hours: number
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
export async function readChart(mint: string, knownPool: string | null = null): Promise<ReadChart | null> {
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
  return { level, real: true, hours, pool }
}
