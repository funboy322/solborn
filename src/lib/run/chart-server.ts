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
import { readChart } from './candles'
import { buildLevel, practiceCandles, type Block } from './level'

const FRESH_MS = 10 * 60 * 1000
const KEEP_S = 24 * 60 * 60
/** One refresh at a time per coin, and a pause after a failed one. */
const RETRY_S = 60

export interface Chart {
  level: Block[]
  /** False for practice hills. */
  real: boolean
  /** Hours the candles cover. */
  hours: number
  /** Why the hills are made up: too few trades, or the prices couldn't be read just now. */
  why?: 'few' | 'busy'
  /** Set when these prices are old or missing: the browser can try to read this coin's itself. */
  ask?: string
}

interface Stored extends Chart {
  at: number
  pool: string
}

const practice = (slug: string, why: 'few' | 'busy'): Chart => ({
  level: buildLevel(practiceCandles(petVariant(slug) + 1), 60)!,
  real: false,
  hours: 0,
  why,
})

export async function chartFor(slug: string): Promise<Chart> {
  const redis = getRedis()
  const key = `run:chart2:${slug}`
  const old = await redis.get<Stored>(key).catch(() => null)
  let last: Chart | null = old ? { level: old.level, real: old.real, hours: old.hours } : null
  if (old && last && Date.now() - old.at < FRESH_MS) return last
  let ask: string | undefined
  try {
    const mint = slug === HOUSE_SLUG ? SBORN_TOKEN_ADDRESS : (await getProductMirror(slug))?.project?.memecoinBrief?.contractAddress
    if (!isMintAddress(mint)) return practice(slug, 'few')
    ask = mint
    if (last) last = { ...last, ask }
    if ((await redis.set(`run:try:${slug}`, 1, { nx: true, ex: RETRY_S })) !== 'OK') return last ?? { ...practice(slug, 'busy'), ask }
    // A coin that graduates moves to a new pool, so the pool is looked up again whenever the old one goes quiet.
    let next = await readChart(mint, old?.pool ?? null)
    if (!next && old?.pool) next = await readChart(mint, null)
    if (!next) return last ?? practice(slug, 'few')
    await redis.set(key, { ...next, at: Date.now() }, { ex: KEEP_S })
    return { level: next.level, real: next.real, hours: next.hours }
  } catch (e) {
    console.warn('[run] chart failed', slug, e instanceof Error ? e.message : e)
    return last ?? { ...practice(slug, 'busy'), ask }
  }
}
