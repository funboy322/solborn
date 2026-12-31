/**
 * Live market numbers for coins with a SolBorn page, read from Solana:
 * the pump.fun bonding curve (market cap, progress to graduation) and the
 * creator's token balance. Results are cached in Redis for 30 seconds so a
 * busy page costs one RPC read per coin per half minute. Every function
 * returns null or an empty map on failure: the pages render without numbers
 * rather than fail.
 */

import { PublicKey } from '@solana/web3.js'
import { OnlinePumpSdk, PumpSdk, bondingCurvePda } from '@pump-fun/pump-sdk'
import {
  DEFAULT_INITIAL_REAL_TOKEN_RESERVES,
  sharePct,
  statsFromCurve,
  type CoinStats,
} from '@/lib/coin-stats'
import { isMintAddress } from '@/lib/mint-address'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { serverConnection } from './server-rpc'

const CACHE_SECONDS = 30

export interface CoinPageStats extends CoinStats {
  /** Creator wallet from the curve account. */
  creator: string
  /** Share of the supply the creator wallet holds now; null when the read failed. */
  creatorPct: number | null
  /** When these numbers were read from Solana (ms). Shown on the page, so a cached copy never claims to be fresher. */
  readAt: number
}

interface DecodedCurve {
  stats: CoinStats
  creator: string
  supply: bigint
}

// pump.fun's starting reserves change rarely; one read per Worker instance.
let initialReserves: Promise<bigint> | null = null

function initialRealTokenReserves(): Promise<bigint> {
  if (!initialReserves) {
    initialReserves = new OnlinePumpSdk(serverConnection())
      .fetchGlobal()
      .then((g) => BigInt(g.initialRealTokenReserves.toString()))
      .catch(() => {
        initialReserves = null
        return DEFAULT_INITIAL_REAL_TOKEN_RESERVES
      })
  }
  return initialReserves
}

async function cacheGet<T>(key: string): Promise<T | null> {
  if (!isRedisConfigured()) return null
  try {
    return (await getRedis().get<T>(key)) ?? null
  } catch {
    return null
  }
}

async function cacheSet(key: string, value: unknown): Promise<void> {
  if (!isRedisConfigured()) return
  try {
    await getRedis().set(key, value, { ex: CACHE_SECONDS })
  } catch {
    // A missed cache write only costs one more RPC read.
  }
}

/** Curves for many mints in one RPC call. Mints without a curve are left out. */
async function readCurves(mints: string[]): Promise<Map<string, DecodedCurve>> {
  const out = new Map<string, DecodedCurve>()
  if (mints.length === 0) return out
  const connection = serverConnection()
  const [infos, initial] = await Promise.all([
    connection.getMultipleAccountsInfo(mints.map((m) => bondingCurvePda(new PublicKey(m)))),
    initialRealTokenReserves(),
  ])
  const sdk = new PumpSdk()
  infos.forEach((info, i) => {
    if (!info) return
    const curve = sdk.decodeBondingCurveNullable(info)
    if (!curve) return
    const supply = BigInt(curve.tokenTotalSupply.toString())
    out.set(mints[i], {
      creator: curve.creator.toBase58(),
      supply,
      stats: statsFromCurve(
        {
          virtualTokenReserves: BigInt(curve.virtualTokenReserves.toString()),
          virtualQuoteReserves: BigInt(curve.virtualQuoteReserves.toString()),
          realTokenReserves: BigInt(curve.realTokenReserves.toString()),
          tokenTotalSupply: supply,
          complete: curve.complete,
        },
        initial,
      ),
    })
  })
  return out
}

/**
 * Uncached market numbers, read now, 100 mints per RPC call. Throws on RPC
 * errors; mints without a curve are left out. The race game uses this for
 * the start and end of each pick.
 */
export async function readCoinStatsFresh(mints: string[]): Promise<Map<string, CoinStats>> {
  const valid = [...new Set(mints.filter((m) => isMintAddress(m)))]
  const out = new Map<string, CoinStats>()
  for (let i = 0; i < valid.length; i += 100) {
    const curves = await readCurves(valid.slice(i, i + 100))
    for (const [mint, c] of curves) out.set(mint, c.stats)
  }
  return out
}

/** The creator wallet on a coin's curve and its numbers, read now. Null when the mint has no pump.fun curve; throws on RPC errors. */
export async function readCurveFresh(mint: string): Promise<{ creator: string; stats: CoinStats } | null> {
  const c = (await readCurves([mint])).get(mint)
  return c ? { creator: c.creator, stats: c.stats } : null
}

/** The same with the supply in raw units. Throws on RPC errors. */
export async function readCurveWithSupply(mint: string): Promise<{ creator: string; stats: CoinStats; supply: bigint } | null> {
  return (await readCurves([mint])).get(mint) ?? null
}

/** Market numbers for the Discover list, keyed by mint. */
export async function getCoinStatsBatch(mints: string[]): Promise<Record<string, CoinStats>> {
  const valid = [...new Set(mints.filter((m) => isMintAddress(m)))].slice(0, 100)
  const result: Record<string, CoinStats> = {}
  if (valid.length === 0) return result

  const cached = await Promise.all(valid.map((m) => cacheGet<CoinStats>(`coinstats:${m}`)))
  const missing: string[] = []
  valid.forEach((m, i) => {
    const hit = cached[i]
    if (hit) result[m] = hit
    else missing.push(m)
  })
  if (missing.length === 0) return result

  try {
    const curves = await readCurves(missing)
    await Promise.all(
      [...curves].map(([mint, c]) => {
        result[mint] = c.stats
        return cacheSet(`coinstats:${mint}`, c.stats)
      }),
    )
  } catch (e) {
    console.error('[coin-stats] batch read failed', e instanceof Error ? e.message : e)
  }
  return result
}

/** Market numbers plus the creator's share, for one coin page. */
export async function getCoinPageStats(mint: string): Promise<CoinPageStats | null> {
  if (!isMintAddress(mint)) return null
  const key = `coinpage:${mint}`
  const hit = await cacheGet<CoinPageStats>(key)
  if (hit) return hit

  try {
    const curve = (await readCurves([mint])).get(mint)
    if (!curve) return null
    let creatorPct: number | null = null
    try {
      const accounts = await serverConnection().getParsedTokenAccountsByOwner(new PublicKey(curve.creator), {
        mint: new PublicKey(mint),
      })
      let held = BigInt(0)
      for (const a of accounts.value) {
        const amount = (a.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } }).parsed?.info
          ?.tokenAmount?.amount
        if (amount && /^\d+$/.test(amount)) held += BigInt(amount)
      }
      creatorPct = sharePct(held, curve.supply)
    } catch (e) {
      console.error('[coin-stats] creator balance failed', e instanceof Error ? e.message : e)
    }
    const stats: CoinPageStats = { ...curve.stats, creator: curve.creator, creatorPct, readAt: Date.now() }
    await cacheSet(key, stats)
    return stats
  } catch (e) {
    console.error('[coin-stats] page read failed', e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * When the mint last appeared in a transaction (ms), from its newest
 * signature: on pump.fun that is a trade almost every time. Cached 30 s;
 * null when the read fails.
 */
export async function getLastActivityAt(mint: string): Promise<number | null> {
  if (!isMintAddress(mint)) return null
  const key = `coinlast:${mint}`
  const hit = await cacheGet<number>(key)
  if (hit) return hit
  try {
    const [newest] = await serverConnection().getSignaturesForAddress(new PublicKey(mint), { limit: 1 })
    const at = newest?.blockTime ? newest.blockTime * 1000 : null
    if (at) await cacheSet(key, at)
    return at
  } catch (e) {
    console.error('[coin-stats] last activity failed', e instanceof Error ? e.message : e)
    return null
  }
}
