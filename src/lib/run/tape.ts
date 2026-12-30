/**
 * A coin's own trades, read from Helius' parsed transactions, as candles. Pure.
 *
 * A trade moves the coin and SOL in opposite directions through one account:
 * the coin's PumpSwap pool, or its bonding curve before that. The price is
 * one divided by the other, so no price service is needed.
 */

import { MIN_CANDLES, buildLevel, type Block, type Candle } from './level'

const WSOL = 'So11111111111111111111111111111111111111112'
/** Trades smaller than this say nothing about the price. */
const MIN_SOL = 0.0005
const DAY = 24 * 60 * 60

/** Time (s), price in SOL, size in SOL. */
export interface Trade {
  at: number
  price: number
  sol: number
}

interface RawTx {
  timestamp?: unknown
  transactionError?: unknown
  tokenTransfers?: { mint?: unknown; tokenAmount?: unknown; fromUserAccount?: unknown; toUserAccount?: unknown }[]
  accountData?: { account?: unknown; nativeBalanceChange?: unknown }[]
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** The trade in one transaction through `market`, or null when it isn't one. */
export function tradeOf(raw: unknown, mint: string, market: string): Trade | null {
  const tx = (raw && typeof raw === 'object' ? raw : {}) as RawTx
  const at = num(tx.timestamp)
  if (!at || tx.transactionError) return null
  let coin = 0
  let sol = 0
  for (const t of Array.isArray(tx.tokenTransfers) ? tx.tokenTransfers : []) {
    const sign = Number(t?.toUserAccount === market) - Number(t?.fromUserAccount === market)
    if (sign === 0) continue
    if (t.mint === mint) coin += sign * num(t.tokenAmount)
    else if (t.mint === WSOL) sol += sign * num(t.tokenAmount)
  }
  // The bonding curve holds plain SOL.
  if (sol === 0) sol = num((Array.isArray(tx.accountData) ? tx.accountData : []).find((a) => a?.account === market)?.nativeBalanceChange) / 1e9
  if (coin === 0 || Math.abs(sol) < MIN_SOL || Math.sign(coin) === Math.sign(sol)) return null
  return { at, price: Math.abs(sol / coin), sol: Math.abs(sol) }
}

/** Trades as candles of `step` seconds. A candle opens where the last one closed. */
export function candlesFrom(trades: readonly Trade[], step: number): Candle[] {
  const out: Candle[] = []
  let close = 0
  for (const t of [...trades].sort((a, b) => a.at - b.at)) {
    const slot = Math.floor(t.at / step) * step
    const last = out[out.length - 1]
    if (last && last[0] === slot) out[out.length - 1] = [slot, last[1], Math.max(last[2], t.price), Math.min(last[3], t.price), t.price, last[5] + t.sol]
    else {
      const open = close || t.price
      out.push([slot, open, Math.max(open, t.price), Math.min(open, t.price), t.price, t.sol])
    }
    close = t.price
  }
  return out
}

/** Windows to look back over, shortest first: a quiet coin needs more days to make a run. */
const WINDOWS = [1, 3, 7] as const
export const LONGEST_WINDOW = WINDOWS[WINDOWS.length - 1] * DAY
const ENOUGH = MIN_CANDLES * 2

/** The level made of the trades before `end` (s), and the hours it covers. Null when there were too few. */
export function levelFrom(trades: readonly Trade[], end: number): { level: Block[]; hours: number } | null {
  for (const days of WINDOWS) {
    const from = trades.filter((t) => t.at < end && t.at >= end - days * DAY)
    if (from.length < ENOUGH) continue
    // A busy coin's trades may only reach back a few hours.
    const span = Math.max(...from.map((t) => t.at)) - Math.min(...from.map((t) => t.at))
    const step = Math.max(60, Math.min(days * 300, Math.ceil(span / 90 / 60) * 60))
    const candles = candlesFrom(from, step)
    if (candles.length < ENOUGH) continue
    const level = buildLevel(candles, step)
    if (level) return { level, hours: Math.max(1, Math.round(span / 3600)) }
  }
  return null
}

/** One line of the list of transactions that touched a market. */
export interface Listed {
  signature: string
  /** Seconds. */
  blockTime: number | null
  err: unknown
}

/**
 * More transactions than this in one second are bots looking at the market,
 * not trading: they come in hundreds and move nothing.
 */
const CROWD = 8

/** The transactions that may be trades worth reading, in the order given. */
export function worthReading(list: readonly Listed[], end: number): string[] {
  const seconds = new Map<number, number>()
  for (const { blockTime: at } of list) if (at) seconds.set(at, (seconds.get(at) ?? 0) + 1)
  return list
    .filter(({ blockTime: at, err }) => at && !err && at < end && at >= end - LONGEST_WINDOW && seconds.get(at)! <= CROWD)
    .map((x) => x.signature)
}

/** Whether the trades read so far, newest first, are enough and nothing older is needed. */
export function readEnough(trades: readonly Trade[], end: number): boolean {
  return trades.some((t) => t.at < end - DAY) && levelFrom(trades, end) !== null
}
