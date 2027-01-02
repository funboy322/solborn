/**
 * "Is the dev still here?": what the chain says about the wallet that made a
 * pump.fun coin, and the notes that wallet signed. Pure and client-safe; the
 * reads are in check-server.ts. States facts only: never a score, a verdict on
 * the coin, or a word about buying it.
 */

import { cleanChainText } from '@/lib/bring'
import type { CoinStats } from '@/lib/coin-stats'
import { isMintAddress } from '@/lib/mint-address'

export const JUPITER_LOCK = 'LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn'
export const STREAMFLOW = 'strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m'
const WSOL = 'So11111111111111111111111111111111111111112'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

export const DAY_MS = 86_400_000
/** A signed note counts as "here" for this long. */
export const HERE_MS = 7 * DAY_MS
export const NOTE_MIN = 3
export const NOTE_MAX = 160
export const NOTES_KEPT = 10
export const CHECKIN_TTL_MS = 5 * 60 * 1000

/** Every open lock of the coin made by one side, added up. */
export interface LockSum {
  count: number
  /** Share of the supply still inside. */
  pct: number
  /** When the first and the last of them are fully open (ms). */
  first: number
  last: number
  by: string[]
}

export interface Locks {
  dev: LockSum
  others: LockSum
}

/** One thing the wallet did with the coin. */
export interface DevMove {
  at: number
  what: 'bought' | 'got' | 'sold' | 'sent' | 'locked' | 'unlocked'
  pct: number
  signature: string | null
}

export const MOVES_SHOWN = 12

export interface DevMoves {
  /** Transactions of this wallet's token account that were read. */
  read: number
  /** Older ones exist and were not read. */
  more: boolean
  sales: number
  soldPct: number
  lastSaleAt: number | null
  /** Left the wallet without money coming in and without a lock. */
  sentPct: number
  /** Who received those, most first. */
  gave: { to: string; pct: number }[]
  /** The latest ones, newest first. */
  list: DevMove[]
}

export interface DevNote {
  note: string
  at: number
}

export interface Market {
  volume24h: number
  buys24h: number
  sells24h: number
}

export interface CheckReport {
  mint: string
  name: string
  ticker: string
  stats: CoinStats
  /** The wallet that made the coin, as pump.fun records it. Null when it names none, or names a program. */
  dev: string | null
  /** Creator fees are shared; `dev` is who set the sharing up. */
  shared: boolean
  /** Null in any field below means the read failed: the page says so. */
  heldPct: number | null
  locks: Locks | null
  moves: DevMoves | null
  devLastAt: number | null
  coinLastAt: number | null
  /** SolBorn page, when the coin has one. */
  page: string | null
  readAt: number
}

export interface CheckView extends CheckReport {
  notes: DevNote[]
}

export interface RecentCheckin extends DevNote {
  mint: string
  ticker: string
  name: string
}

export type DevState = 'here' | 'quiet' | 'silent' | 'unknown'

export function devState(v: Pick<CheckView, 'notes' | 'devLastAt'>, now: number): DevState {
  const last = v.notes[0]?.at
  if (last && now - last < HERE_MS) return 'here'
  if (v.devLastAt === null) return 'unknown'
  return now - v.devLastAt < HERE_MS ? 'quiet' : 'silent'
}

export const STATE_TITLE: Record<DevState, string> = {
  here: 'The dev is here',
  quiet: 'The wallet is active',
  silent: 'No sign of the dev',
  unknown: 'Can’t tell',
}

export function ago(at: number, now: number): string {
  const min = Math.max(0, Math.floor((now - at) / 60_000))
  if (min < 1) return 'just now'
  const [n, unit] = min < 60 ? [min, 'minute'] : min < 48 * 60 ? [Math.floor(min / 60), 'hour'] : [Math.floor(min / 1440), 'day']
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`
}

export function dayText(at: number): string {
  return new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

/** Share of supply in percent, fine enough that a small holding doesn't read as none. */
export function shareOf(held: bigint, supply: bigint): number {
  if (supply <= BigInt(0) || held <= BigInt(0)) return 0
  return Math.max(Number((held * BigInt(1_000_000_000)) / supply) / 10_000_000, 1e-7)
}

/** Cut, not rounded: 11.36% locked must not read as more than it is. */
export function pctText(p: number): string {
  if (p <= 0) return '0%'
  if (p < 0.01) return 'under 0.01%'
  const k = p < 1 ? 100 : 10
  return `${Math.floor(p * k + 1e-9) / k}%`
}

export function stateLine(v: Pick<CheckView, 'dev' | 'notes' | 'devLastAt'>, now: number): string {
  const state = devState(v, now)
  if (state === 'here') return `Signed in with the creator wallet ${ago(v.notes[0].at, now)}.`
  if (!v.dev) return 'pump.fun doesn’t name a wallet as the creator of this coin.'
  const before = v.notes[0] ? ` The last check-in was ${ago(v.notes[0].at, now)}.` : ' The dev hasn’t checked in here.'
  if (state === 'unknown') return `We couldn’t tell when the creator wallet was last used.${before}`
  return `The creator wallet was last used ${ago(v.devLastAt!, now)}.${before}`
}

/* ---------- what the wallet did with the coin ---------- */

/** The parts of a parsed Helius transaction this reads. */
export interface ParsedTx {
  signature?: string
  timestamp?: number
  feePayer?: string
  transactionError?: unknown
  instructions?: { programId?: string; innerInstructions?: { programId?: string }[] }[]
  accountData?: {
    account?: string
    nativeBalanceChange?: number
    tokenBalanceChanges?: { userAccount?: string; mint?: string; rawTokenAmount?: { tokenAmount?: string } }[]
  }[]
}

/** More SOL than closing a token account gives back. */
const RENT_LAMPORTS = 2_500_000

function tokenChange(tx: ParsedTx, wallet: string, mint: string): bigint {
  let sum = BigInt(0)
  for (const a of tx.accountData ?? [])
    for (const b of a.tokenBalanceChanges ?? []) {
      const raw = b.rawTokenAmount?.tokenAmount ?? ''
      if (b.userAccount === wallet && b.mint === mint && /^-?\d+$/.test(raw)) sum += BigInt(raw)
    }
  return sum
}

/** Wallets that gained the coin in a transaction, apart from the one that sent it. */
function receivers(tx: ParsedTx, sender: string, mint: string): string[] {
  const all = (tx.accountData ?? []).flatMap((a) => a.tokenBalanceChanges ?? []).filter((b) => b.mint === mint && b.userAccount && b.userAccount !== sender)
  return [...new Set(all.map((b) => b.userAccount!))].filter((w) => tokenChange(tx, w, mint) > BigInt(0))
}

/** Tokens out and money in is a sale; tokens out to a lock is a lock; the rest was sent away. */
export function devMoves(txs: ParsedTx[], wallet: string, mint: string, supply: bigint, more: boolean): DevMoves {
  const out: DevMoves = { read: txs.length, more, sales: 0, soldPct: 0, lastSaleAt: null, sentPct: 0, gave: [], list: [] }
  const gave = new Map<string, bigint>()
  const share = (raw: bigint) => (supply > BigInt(0) ? Number((raw * BigInt(1_000_000)) / supply) / 10_000 : 0)
  for (const tx of txs) {
    if (tx.transactionError) continue
    const change = tokenChange(tx, wallet, mint)
    if (change === BigInt(0)) continue
    const note = (what: DevMove['what']) =>
      out.list.push({ at: (tx.timestamp ?? 0) * 1000, what, pct: share(change < BigInt(0) ? -change : change), signature: tx.signature ?? null })
    const programs = (tx.instructions ?? []).flatMap((i) => [i.programId, ...(i.innerInstructions ?? []).map((n) => n.programId)])
    if (programs.includes(JUPITER_LOCK) || programs.includes(STREAMFLOW)) {
      note(change < BigInt(0) ? 'locked' : 'unlocked')
      continue
    }
    const lamports = tx.accountData?.find((a) => a.account === wallet)?.nativeBalanceChange ?? 0
    if (change > BigInt(0)) {
      const spent = lamports < -RENT_LAMPORTS || tokenChange(tx, wallet, WSOL) < BigInt(0) || tokenChange(tx, wallet, USDC) < BigInt(0)
      note(spent ? 'bought' : 'got')
      continue
    }
    const paid = lamports > RENT_LAMPORTS || tokenChange(tx, wallet, WSOL) > BigInt(0) || tokenChange(tx, wallet, USDC) > BigInt(0)
    if (!paid) {
      out.sentPct += share(-change)
      note('sent')
      for (const to of receivers(tx, wallet, mint)) gave.set(to, (gave.get(to) ?? BigInt(0)) + tokenChange(tx, to, mint))
      continue
    }
    note('sold')
    out.sales++
    out.soldPct += share(-change)
    out.lastSaleAt = Math.max(out.lastSaleAt ?? 0, (tx.timestamp ?? 0) * 1000) || null
  }
  out.gave = [...gave].map(([to, raw]) => ({ to, pct: share(raw) })).sort((a, b) => b.pct - a.pct).slice(0, 40)
  out.list = out.list.sort((a, b) => b.at - a.at).slice(0, MOVES_SHOWN)
  return out
}

/** When the wallet last paid for a transaction itself: anyone can send dust to it, so arrivals don't count. */
export function lastSignedAt(txs: ParsedTx[], wallet: string): number | null {
  const at = Math.max(0, ...txs.filter((t) => t.feePayer === wallet).map((t) => t.timestamp ?? 0))
  return at ? at * 1000 : null
}

/* ---------- locks ---------- */

/** A lock before its balance is turned into a share of the supply. */
export interface RawLock {
  by: 'Jupiter Lock' | 'Streamflow'
  maker: string
  until: number
  left: bigint | null
  /** Token account holding it, when the amount is read from there. */
  vault: string | null
}

export function finishLocks(raw: RawLock[], dev: string | null, supply: bigint, now: number): Locks {
  const open = raw.filter((l) => l.left !== null && l.left > BigInt(0) && l.until > now)
  const sum = (list: RawLock[]): LockSum => {
    const total = list.reduce((n, l) => n + l.left!, BigInt(0))
    const ends = list.map((l) => l.until)
    return {
      count: list.length,
      pct: supply > BigInt(0) ? Number((total * BigInt(1_000_000)) / supply) / 10_000 : 0,
      first: ends.length ? Math.min(...ends) : 0,
      last: ends.length ? Math.max(...ends) : 0,
      by: [...new Set(list.map((l) => l.by))],
    }
  }
  return { dev: sum(open.filter((l) => l.maker === dev)), others: sum(open.filter((l) => l.maker !== dev)) }
}

export function lockLine(l: LockSum): string {
  const by = l.by.join(' and ')
  if (l.count === 1) return `${pctText(l.pct)} of supply until ${dayText(l.last)}, ${by}`
  return `${pctText(l.pct)} of supply in ${l.count} locks, the first opens ${dayText(l.first)}, ${by}`
}

/* ---------- check-in ---------- */

export type NoteError = 'note-short' | 'note-long' | 'note-link'

/** One plain line. No links and no addresses: a signed note must not send readers anywhere. */
export function cleanNote(input: unknown): { note: string } | { error: NoteError } {
  if (typeof input === 'string' && [...input.trim()].length > NOTE_MAX) return { error: 'note-long' }
  const note = cleanChainText(input, NOTE_MAX)
  if ([...note].length < NOTE_MIN) return { error: 'note-short' }
  if (/:\/\/|\bwww\.|\bt\.me\b|\bdiscord\.gg\b|\w\.[a-z]{2,12}\/|[1-9A-HJ-NP-Za-km-z]{32,}/i.test(note)) return { error: 'note-link' }
  return { note }
}

/** What the creator wallet signs. The note is inside, so it can't be changed after. */
export function checkinMessage(mint: string, wallet: string, note: string, issuedAt: number): string {
  return ['SolBorn: dev check-in', `Coin: ${mint}`, `Wallet: ${wallet}`, `Note: ${note}`, `Issued: ${issuedAt}`].join('\n')
}

export function isNote(v: unknown): v is DevNote {
  const n = v as DevNote | null
  return Boolean(n && typeof n.note === 'string' && typeof n.at === 'number')
}

export const isRecent = (v: unknown): v is RecentCheckin =>
  isNote(v) && isMintAddress((v as RecentCheckin).mint) && typeof (v as RecentCheckin).ticker === 'string'

export function checkPost(v: CheckView, now: number): string {
  const state = devState(v, now)
  const locked = v.locks?.dev.pct ?? 0
  const lines = [
    state === 'here' ? `the $${v.ticker} dev is here` : `is the $${v.ticker} dev still here?`,
    state === 'here' ? `"${v.notes[0].note}"` : stateLine(v, now).toLowerCase().replace(/\.$/, ''),
  ]
  if (locked > 0) lines.push(`${pctText(locked)} of supply locked by the dev`)
  return lines.join('\n\n')
}
