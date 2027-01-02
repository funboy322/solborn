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
  shareOf,
  type CheckReport,
  type CheckView,
  type DevNote,
  type Locks,
  type RawLock,
  type RecentCheckin,
} from '@/lib/check'
import { JUPITER_MINT_AT, STREAMFLOW_MINT_AT, jupiterLock, streamflowLock } from '@/lib/check-locks'
import { NO_CREATOR } from '@/lib/bring'
import { pageOf } from '@/lib/coin-page'
import { readChainCoin } from '@/lib/pump/chain-coin'
import { readCurveWithSupply } from '@/lib/pump/coin-stats-server'
import { serverConnection } from '@/lib/pump/server-rpc'
import { addressTxs, asParsed } from '@/lib/pump/wallet-txs'
import { hitRateLimit } from '@/lib/rate-limit'
import { getRedis } from '@/lib/redis'

const CACHE_SECONDS = 300
/** A report with a part that failed to read is made again sooner. */
const PARTIAL_SECONDS = 45
const FRESH_PER_DAY = 2500
/** Transactions read: of the wallet with this coin, and of the wallet at all. */
const COIN_TXS = 75
const WALLET_TXS = 25

const reportKey = (mint: string) => `check:report2:${mint}`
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

async function readWallet(c: Connection, mint: string, dev: string, supply: bigint, program: PublicKey) {
  const owner = new PublicKey(dev)
  const coin = new PublicKey(mint)
  const [ata] = PublicKey.findProgramAddressSync(
    [owner.toBuffer(), program.toBuffer(), coin.toBuffer()],
    new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'),
  )
  const [held, onCoin, onWallet] = await Promise.all([
    c.getParsedTokenAccountsByOwner(owner, { mint: coin }),
    addressTxs(ata.toBase58(), 'desc', COIN_TXS).catch(logged('moves failed')),
    addressTxs(dev, 'desc', WALLET_TXS).catch(logged('wallet moves failed')),
  ])
  const sum = held.value.reduce((n, a) => n + BigInt((a.account.data.parsed as { info: { tokenAmount: { amount: string } } }).info.tokenAmount.amount), BigInt(0))
  const signed = [...(onCoin ?? []), ...(onWallet ?? [])].map(asParsed)
  return {
    heldPct: shareOf(sum, supply),
    moves: onCoin && devMoves(onCoin.map(asParsed), dev, mint, supply, onCoin.length === COIN_TXS),
    devLastAt: onWallet && lastSignedAt(signed, dev),
  }
}

async function readCoinLastAt(c: Connection, mint: string): Promise<number | null> {
  const list = await c.getSignaturesForAddress(new PublicKey(mint), { limit: 300 })
  const ok = list.find((s) => !s.err && s.blockTime)
  return ok ? ok.blockTime! * 1000 : null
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
  const [moves, locks, coinLastAt, page] = await Promise.all([
    dev ? readWallet(c, mint, dev, supply, account.owner).catch(logged('wallet failed')) : null,
    readLocks(c, mint, dev, supply, now).catch(logged('locks failed')),
    readCoinLastAt(c, mint).catch(logged('last trade failed')),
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
    const whole = report.locks && (!report.dev || (report.moves && report.devLastAt))
    await redis.set(reportKey(mint), report, { ex: whole ? CACHE_SECONDS : PARTIAL_SECONDS })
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
