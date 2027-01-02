/**
 * Reads the wallet map behind /check/<coin>: the biggest holders and where
 * each wallet's first SOL came from. Where a wallet started never changes, so
 * that is kept for a month and a coin looked at twice costs little. A read
 * that fails leaves a wallet untraced; it never makes a tie.
 */

import { PublicKey, type Connection } from '@solana/web3.js'
import { bondingCurvePda, canonicalPumpPoolPda } from '@pump-fun/pump-sdk'
import { JUPITER_LOCK, STREAMFLOW, shareOf } from '@/lib/check'
import { CheckError, checkCoin } from '@/lib/check-server'
import { findGroups, type CoinMap } from '@/lib/check-map'
import { serverConnection } from '@/lib/pump/server-rpc'
import { addressTxs, type RawTx } from '@/lib/pump/wallet-txs'
import { getRedis } from '@/lib/redis'

const CACHE_SECONDS = 300
/** A map with wallets that failed to read is asked for again sooner. */
const PARTIAL_SECONDS = 45
const SOURCE_DAYS = 30
/** This many transactions is more than a person's spare wallet makes. */
const MANY = 1000
const WEEK_S = 7 * 86_400
/** Helius answers only so many calls a second. */
const AT_ONCE = 5

const mapKey = (mint: string) => `check:map:${mint}`
const sourceKey = (wallet: string) => `check:source:${wallet}`
const steadyKey = (wallet: string) => `check:steady:${wallet}`

/**
 * Who sent a wallet its first SOL, from its oldest transactions. Null when it
 * wasn't a plain arrival from someone who signed: coins sold into a pool also
 * bring SOL, and a pool starts nobody.
 */
export function firstSource(txs: RawTx[], wallet: string): string | null {
  for (const tx of txs) {
    const keys = tx.transaction?.message?.accountKeys
    const [pre, post] = [tx.meta?.preBalances, tx.meta?.postBalances]
    if (tx.meta?.err || !keys || !pre || !post) continue
    const me = keys.findIndex((k) => k.pubkey === wallet)
    if (me < 0 || post[me] <= pre[me]) continue
    if (pre[me] > 0) return null
    let from = -1
    keys.forEach((_, i) => {
      if (i !== me && post[i] < pre[i] && (from < 0 || post[i] - pre[i] < post[from] - pre[from])) from = i
    })
    return from >= 0 && keys[from].signer ? (keys[from].pubkey ?? null) : null
  }
  return null
}

/** Where each wallet started. A wallet missing from the answer couldn't be read. */
async function readSources(wallets: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>()
  if (wallets.length === 0) return out
  const redis = getRedis()
  const kept = await redis.mget<(string | null)[]>(...wallets.map(sourceKey))
  const missing = wallets.filter((w, i) => {
    if (kept[i]) out.set(w, kept[i] === '-' ? null : kept[i])
    return !kept[i]
  })
  const save = redis.pipeline()
  let read = 0
  const queue = [...missing]
  const worker = async () => {
    for (let w = queue.shift(); w; w = queue.shift()) {
      try {
        const from = firstSource(await addressTxs(w, 'asc', 5), w)
        out.set(w, from)
        save.set(sourceKey(w), from ?? '-', { ex: SOURCE_DAYS * 86_400 })
        read++
      } catch (e) {
        console.error('[check] source failed', e instanceof Error ? e.message : e)
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
  if (read) await save.exec()
  return out
}

/**
 * Does this wallet send SOL to everyone? An outsider with a thousand
 * transactions is taken for an exchange, a bridge or a bot; a holder only when
 * it made them within a week. When it can't be read, yes: no tie is claimed.
 */
async function isSteady(c: Connection, source: string, holder: boolean): Promise<boolean> {
  const redis = getRedis()
  let pace = await redis.get<number>(steadyKey(source))
  if (pace === null) {
    const list = await c.getSignaturesForAddress(new PublicKey(source), { limit: MANY }).catch(() => [])
    if (list.length === 0) return true
    // Seconds its last thousand transactions took; -1 when it has made fewer.
    pace = list.length < MANY ? -1 : (list[0].blockTime ?? 0) - (list[list.length - 1].blockTime ?? 0)
    await redis.set(steadyKey(source), pace, { ex: 7 * 86_400 })
  }
  return pace >= 0 && (!holder || pace < WEEK_S)
}

interface Held {
  owner: string
  raw: bigint
}

async function readHolders(c: Connection, mint: PublicKey) {
  const top = await c.getTokenLargestAccounts(mint)
  const infos = await c.getMultipleAccountsInfo(top.value.map((v) => v.address))
  const by = new Map<string, bigint>()
  infos.forEach((a) => {
    // A token account keeps its owner at byte 32 and its amount at byte 64.
    if (!a || a.data.length < 72) return
    const owner = new PublicKey(a.data.subarray(32, 64)).toBase58()
    by.set(owner, (by.get(owner) ?? BigInt(0)) + a.data.readBigUInt64LE(64))
  })
  const held: Held[] = [...by].map(([owner, raw]) => ({ owner, raw })).filter((h) => h.raw > BigInt(0))
  const people = held.filter((h) => PublicKey.isOnCurve(new PublicKey(h.owner).toBytes()))
  const programs = held.filter((h) => !people.includes(h))
  const run = programs.length ? await c.getMultipleAccountsInfo(programs.map((h) => new PublicKey(h.owner))) : []
  return { people, programs: programs.map((h, i) => ({ ...h, program: run[i]?.owner.toBase58() ?? null })) }
}

async function buildMap(mint: string): Promise<{ map: CoinMap; whole: boolean }> {
  const report = await checkCoin(mint)
  const c = serverConnection()
  const coin = new PublicKey(mint)
  const [holders, account] = await Promise.all([readHolders(c, coin), c.getAccountInfo(coin)])
  if (!account) throw new CheckError('not-pump')
  const supply = account.data.readBigUInt64LE(36)
  const pct = (list: Held[]) => shareOf(list.reduce((n, h) => n + h.raw, BigInt(0)), supply)

  const market = new Set([bondingCurvePda(coin).toBase58(), canonicalPumpPoolPda(coin).toBase58()])
  const isLock = (p: { program: string | null }) => p.program === JUPITER_LOCK || p.program === STREAMFLOW
  const pool = holders.programs.filter((p) => market.has(p.owner))
  const locks = holders.programs.filter((p) => isLock(p))
  // A lock's vault can belong to itself, which names no lock program: the report's own sum covers those.
  const lockedPct = Math.max(pct(locks), (report.locks?.dev.pct ?? 0) + (report.locks?.others.pct ?? 0))
  const rest = holders.programs.filter((p) => !market.has(p.owner) && !isLock(p))

  const people = holders.people.filter((h) => h.owner !== report.dev).sort((a, b) => (a.raw < b.raw ? 1 : -1))
  const names = people.map((h) => h.owner)
  const sources = await readSources(report.dev ? [report.dev, ...names] : names)
  const candidates = findGroups(names, report.dev, sources, () => false).filter((g) => g.from !== 'dev')
  const steady = new Set<string>()
  await Promise.all(
    candidates.map(async (g) => {
      if (await isSteady(c, g.source, g.from === 'holder')) steady.add(g.source)
    }),
  )
  const groups = findGroups(names, report.dev, sources, (s) => steady.has(s))
  const sourceOf = (w: string) => groups.find((g) => g.members.includes(w))?.source ?? null
  const gave = new Map((report.moves?.gave ?? []).map((g) => [g.to, g.pct]))
  const map: CoinMap = {
    wallets: people.map((h) => ({ wallet: h.owner, pct: shareOf(h.raw, supply), gotPct: gave.get(h.owner) ?? 0, source: sourceOf(h.owner) })),
    groups,
    dev: report.dev,
    supply: { pool: pct(pool), locked: lockedPct, dev: report.heldPct ?? 0, programs: Math.max(0, pct([...locks, ...rest]) - lockedPct) },
    poolName: report.stats.graduated ? 'PumpSwap pool' : 'Unsold on the curve',
    untraced: names.filter((w) => !sources.get(w)).length,
    readAt: Date.now(),
  }
  return { map, whole: names.every((w) => sources.has(w)) }
}

/** The map, kept for five minutes. Throws CheckError, or whatever Solana or Redis throws. */
export async function coinMap(mint: string): Promise<CoinMap> {
  const redis = getRedis()
  const kept = await redis.get<CoinMap>(mapKey(mint))
  if (kept) return kept
  const { map, whole } = await buildMap(mint)
  await redis.set(mapKey(mint), map, { ex: whole ? CACHE_SECONDS : PARTIAL_SECONDS })
  return map
}
