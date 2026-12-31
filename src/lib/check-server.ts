/**
 * Builds the report behind /check: one coin, the wallet that made it, and what
 * that wallet did. Every read apart from the coin itself may fail on its own;
 * the page then says that part couldn't be read. A report is kept for five
 * minutes, and there is a daily ceiling on fresh ones, because reading a
 * wallet's moves is the costliest call the site makes.
 */

import { PublicKey, type Connection } from '@solana/web3.js'
import { PUMP_SDK, feeSharingConfigPda } from '@pump-fun/pump-sdk'
import {
  JUPITER_LOCK,
  NOTES_KEPT,
  HERE_MS,
  STREAMFLOW,
  devMoves,
  finishLocks,
  isNote,
  isRecent,
  lastSignedAt,
  type CheckReport,
  type CheckView,
  type DevNote,
  type Locks,
  type Market,
  type ParsedTx,
  type RawLock,
  type RecentCheckin,
} from '@/lib/check'
import { JUPITER_MINT_AT, STREAMFLOW_MINT_AT, jupiterLock, streamflowLock } from '@/lib/check-locks'
import { NO_CREATOR } from '@/lib/bring'
import { pageOf } from '@/lib/coin-page'
import { sharePct } from '@/lib/coin-stats'
import { readChainCoin } from '@/lib/pump/chain-coin'
import { readCurveWithSupply } from '@/lib/pump/coin-stats-server'
import { heliusRpcUrl, serverConnection } from '@/lib/pump/server-rpc'
import { hitRateLimit } from '@/lib/rate-limit'
import { getRedis } from '@/lib/redis'

const CACHE_SECONDS = 300
const FRESH_PER_DAY = 2500
const READ_MS = 8_000
/** Signatures asked for, and transactions read in full: the parser takes 100 at a time. */
const SIGNATURES = 1000
const SIGNATURE_PAGES = 4
const COIN_TXS = 75
const WALLET_TXS = 25

const reportKey = (mint: string) => `check:report:${mint}`
const notesKey = (mint: string) => `check:notes:${mint}`
const RECENT_KEY = 'check:recent'
const recentKey = (mint: string) => `check:last:${mint}`

const logged = (what: string) => (e: unknown) => {
  console.error(`[check] ${what}`, e instanceof Error ? e.message : e)
  return null
}

export type CheckFailure = 'not-pump' | 'coin-nameless' | 'rpc-error' | 'check-full'
export class CheckError extends Error {
  constructor(readonly code: CheckFailure) {
    super(code)
  }
}

/** An address no key can sign for belongs to a program: it has no moves of its own to read. */
const wallet = (address: string) => (PublicKey.isOnCurve(new PublicKey(address).toBytes()) ? address : null)

/**
 * The wallet that made the coin. When creator fees are shared, the curve names
 * the sharing account instead, and that account names the wallet that set it up.
 */
export async function devOf(mint: string, creator: string, connection: Connection = serverConnection()): Promise<{ dev: string | null; shared: boolean }> {
  if (creator === NO_CREATOR) return { dev: null, shared: false }
  const config = feeSharingConfigPda(new PublicKey(mint))
  if (config.toBase58() !== creator) return { dev: wallet(creator), shared: false }
  const info = await connection.getAccountInfo(config)
  return { dev: info ? wallet(PUMP_SDK.decodeSharingConfig(info).admin.toBase58()) : null, shared: true }
}

async function readLocks(c: Connection, mint: string, dev: string | null, supply: bigint, now: number): Promise<Locks> {
  const of = (program: string, offset: number) =>
    c.getProgramAccounts(new PublicKey(program), { filters: [{ memcmp: { offset, bytes: mint } }] })
  const [jup, flow] = await Promise.all([of(JUPITER_LOCK, JUPITER_MINT_AT), of(STREAMFLOW, STREAMFLOW_MINT_AT)])
  const raw: RawLock[] = [...jup.map((a) => jupiterLock(a.account.data)), ...flow.map((a) => streamflowLock(a.account.data))]
    .filter((l) => l !== null)
    .filter((l) => l.until > now)
  const vaults = raw.filter((l) => l.vault).slice(0, 100)
  if (vaults.length) {
    const infos = await c.getMultipleAccountsInfo(vaults.map((l) => new PublicKey(l.vault!)))
    // A token account keeps its amount at byte 64.
    infos.forEach((a, i) => (vaults[i].left = a && a.data.length >= 72 ? a.data.readBigUInt64LE(64) : BigInt(0)))
  }
  return finishLocks(raw, dev, supply, now)
}

async function parseTxs(signatures: string[]): Promise<ParsedTx[]> {
  if (signatures.length === 0) return []
  const rpc = heliusRpcUrl()
  const apiKey = rpc && new URL(rpc).searchParams.get('api-key')
  if (!apiKey) throw new Error('no-helius-key')
  const res = await fetch(`https://api.helius.xyz/v0/transactions?api-key=${apiKey}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ transactions: signatures }),
    signal: AbortSignal.timeout(READ_MS),
  })
  if (!res.ok) throw new Error(`parser HTTP ${res.status}`)
  const body = (await res.json()) as unknown
  if (!Array.isArray(body)) throw new Error('parser answer')
  return body as ParsedTx[]
}

/** A busy coin's token accounts collect thousands of bots' failed transactions, so this pages past them. */
async function coinSignatures(c: Connection, account: PublicKey) {
  const good: string[] = []
  let before: string | undefined
  for (let page = 0; page < SIGNATURE_PAGES; page++) {
    const list = await c.getSignaturesForAddress(account, { limit: SIGNATURES, before })
    good.push(...list.filter((s) => !s.err).map((s) => s.signature))
    if (list.length < SIGNATURES) return { good, all: true }
    if (good.length > COIN_TXS) break
    before = list[list.length - 1].signature
  }
  return { good, all: false }
}

async function readWallet(c: Connection, mint: string, dev: string, supply: bigint, program: PublicKey) {
  const owner = new PublicKey(dev)
  const coin = new PublicKey(mint)
  const [ata] = PublicKey.findProgramAddressSync(
    [owner.toBuffer(), program.toBuffer(), coin.toBuffer()],
    new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'),
  )
  const [held, onCoin, onWallet] = await Promise.all([
    c.getParsedTokenAccountsByOwner(owner, { mint: coin }),
    coinSignatures(c, ata),
    c.getSignaturesForAddress(owner, { limit: WALLET_TXS * 2 }),
  ])
  const sum = held.value.reduce((n, a) => n + BigInt((a.account.data.parsed as { info: { tokenAmount: { amount: string } } }).info.tokenAmount.amount), BigInt(0))
  const mine = onCoin.good.slice(0, COIN_TXS)
  const latest = onWallet.filter((s) => !s.err).map((s) => s.signature).slice(0, WALLET_TXS)
  const parsed = await parseTxs([...new Set([...mine, ...latest])]).catch(logged('moves failed'))
  const wanted = new Set(mine)
  const moved = (parsed ?? []).filter((t) => wanted.has((t as { signature?: string }).signature ?? ''))
  const signed = parsed && lastSignedAt(parsed, dev)
  return {
    heldPct: sharePct(sum, supply),
    moves:
      parsed &&
      devMoves(
        moved,
        dev,
        mint,
        supply,
        // The parser may leave some out; then this isn't the whole story either.
        !onCoin.all || onCoin.good.length > moved.length,
      ),
    devLastAt: signed,
  }
}

async function readCoinLastAt(c: Connection, mint: string): Promise<number | null> {
  const list = await c.getSignaturesForAddress(new PublicKey(mint), { limit: 300 })
  const ok = list.find((s) => !s.err && s.blockTime)
  return ok ? ok.blockTime! * 1000 : null
}

interface Pair {
  baseToken?: { address?: string }
  volume?: { h24?: number }
  txns?: { h24?: { buys?: number; sells?: number } }
}

async function readMarket(mint: string): Promise<Market | null> {
  const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, { signal: AbortSignal.timeout(5_000) })
  if (!res.ok) throw new Error(`market HTTP ${res.status}`)
  const pairs = ((await res.json()) as Pair[]).filter((p) => p.baseToken?.address === mint)
  if (pairs.length === 0) return null
  const sum = (f: (p: Pair) => number | undefined) => pairs.reduce((n, p) => n + (Number(f(p)) || 0), 0)
  return { volume24h: sum((p) => p.volume?.h24), buys24h: sum((p) => p.txns?.h24?.buys), sells24h: sum((p) => p.txns?.h24?.sells) }
}

async function buildReport(mint: string): Promise<CheckReport> {
  const c = serverConnection()
  const now = Date.now()
  const [curve, coin, account] = await Promise.all([
    readCurveWithSupply(mint),
    readChainCoin(mint),
    c.getAccountInfo(new PublicKey(mint)),
  ]).catch((e) => {
    logged('coin read failed')(e)
    throw new CheckError('rpc-error')
  })
  if (!curve || !account || account.data.length < 44) throw new CheckError('not-pump')
  if (!coin) throw new CheckError('coin-nameless')
  // The mint's own supply: coins get burned, and the curve remembers the old number.
  const supply = account.data.readBigUInt64LE(36)
  const { dev, shared } = await devOf(mint, curve.creator, c).catch((e) => {
    logged('dev read failed')(e)
    throw new CheckError('rpc-error')
  })
  const [moves, locks, coinLastAt, market, page] = await Promise.all([
    dev ? readWallet(c, mint, dev, supply, account.owner).catch(logged('wallet failed')) : null,
    readLocks(c, mint, dev, supply, now).catch(logged('locks failed')),
    readCoinLastAt(c, mint).catch(logged('last trade failed')),
    readMarket(mint).catch(logged('market failed')),
    pageOf(mint, dev ?? curve.creator).catch(logged('page failed')),
  ])
  return {
    mint,
    name: coin.name,
    ticker: coin.ticker,
    stats: curve.stats,
    dev,
    shared,
    heldPct: moves?.heldPct ?? null,
    moves: moves?.moves ?? null,
    devLastAt: moves?.devLastAt ?? null,
    locks,
    coinLastAt,
    market,
    page,
    readAt: now,
  }
}

export async function readNotes(mint: string): Promise<DevNote[]> {
  return ((await getRedis().lrange<unknown>(notesKey(mint), 0, NOTES_KEPT - 1)) ?? []).filter(isNote).map(({ note, at }) => ({ note, at }))
}

/** The report with the dev's notes. Throws CheckError, or whatever Redis throws. */
export async function checkCoin(mint: string): Promise<CheckView> {
  const redis = getRedis()
  let report = await redis.get<CheckReport>(reportKey(mint))
  if (!report) {
    if (!(await hitRateLimit(redis, 'check-fresh', FRESH_PER_DAY, 86_400_000)).ok) throw new CheckError('check-full')
    report = await buildReport(mint)
    await redis.set(reportKey(mint), report, { ex: CACHE_SECONDS })
  }
  return { ...report, notes: await readNotes(mint) }
}

/** Writes a checked note down, newest first. */
export async function saveCheckin(entry: RecentCheckin): Promise<void> {
  const tx = getRedis().multi()
  tx.lpush(notesKey(entry.mint), { note: entry.note, at: entry.at })
  tx.ltrim(notesKey(entry.mint), 0, NOTES_KEPT - 1)
  tx.set(recentKey(entry.mint), entry, { ex: Math.ceil(HERE_MS / 1000) })
  tx.zadd(RECENT_KEY, { score: entry.at, member: entry.mint })
  tx.zremrangebyscore(RECENT_KEY, 0, entry.at - HERE_MS)
  await tx.exec()
}

/** Coins whose dev checked in this week, newest first. */
export async function recentCheckins(limit = 12): Promise<RecentCheckin[]> {
  const redis = getRedis()
  const mints = await redis.zrange<string[]>(RECENT_KEY, 0, limit - 1, { rev: true })
  if (!mints.length) return []
  const rows = await redis.mget<unknown[]>(...mints.map(recentKey))
  return rows.filter(isRecent)
}
