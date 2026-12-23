/**
 * Market numbers for a pump.fun coin, worked out from its bonding curve
 * account. Pure functions; the RPC reads are in pump/coin-stats-server.ts.
 */

export interface CurveNumbers {
  virtualTokenReserves: bigint
  virtualQuoteReserves: bigint
  realTokenReserves: bigint
  tokenTotalSupply: bigint
  complete: boolean
}

export interface CoinStats {
  /** Market cap in SOL from the curve price; null once the coin has graduated. */
  marketCapSol: number | null
  /** Share of the curve's sellable tokens already bought, 0 to 100. */
  progressPct: number
  /** The curve is complete and trading moved to the PumpSwap pool. */
  graduated: boolean
}

/** Tokens the curve starts with for sale (pump.fun Global, mainnet, 6 decimals). Used when Global can't be read. */
export const DEFAULT_INITIAL_REAL_TOKEN_RESERVES = BigInt(793_100_000_000_000)

const LAMPORTS_PER_SOL = 1_000_000_000

export function statsFromCurve(curve: CurveNumbers, initialRealTokenReserves: bigint): CoinStats {
  if (curve.complete || curve.virtualTokenReserves <= BigInt(0)) {
    return { marketCapSol: null, progressPct: 100, graduated: curve.complete }
  }
  const capLamports = (curve.tokenTotalSupply * curve.virtualQuoteReserves) / curve.virtualTokenReserves
  let progress = 0
  if (initialRealTokenReserves > BigInt(0) && curve.realTokenReserves <= initialRealTokenReserves) {
    const sold = initialRealTokenReserves - curve.realTokenReserves
    progress = Number((sold * BigInt(10_000)) / initialRealTokenReserves) / 100
  }
  return {
    marketCapSol: Number(capLamports) / LAMPORTS_PER_SOL,
    progressPct: Math.min(100, Math.max(0, progress)),
    graduated: false,
  }
}

/** Percent of the supply held, two decimals. */
export function sharePct(held: bigint, supply: bigint): number {
  if (supply <= BigInt(0) || held <= BigInt(0)) return 0
  return Number((held * BigInt(10_000)) / supply) / 100
}

/** "31.8 SOL", "412 SOL", "1,204 SOL". */
export function formatSol(sol: number): string {
  if (sol < 100) return `${sol.toFixed(1)} SOL`
  return `${Math.round(sol).toLocaleString('en-US')} SOL`
}

/** "8%", "0.4%", "under 0.1%". */
export function formatPct(pct: number): string {
  if (pct <= 0) return '0%'
  if (pct < 0.1) return 'under 0.1%'
  if (pct < 10) return `${Number(pct.toFixed(1))}%`
  return `${Math.round(pct)}%`
}
