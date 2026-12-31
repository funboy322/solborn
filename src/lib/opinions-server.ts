/** Keeps holders' opinions and reads their balances. Server only. */

import { PublicKey } from '@solana/web3.js'
import { shareOf } from '@/lib/check'
import { OPINIONS_MAX, shortWallet, sortOpinions, type Opinion } from '@/lib/opinions'
import { serverConnection } from '@/lib/pump/server-rpc'
import { getRedis } from '@/lib/redis'

const HELD_SECONDS = 300
const SIGNATURES = 1000

const saidKey = (mint: string) => `check:said:${mint}`
const heldKey = (mint: string) => `check:held:${mint}`
/** Wallets that may not write any more. Filled by scripts/hide-opinion.mts. */
const MUTED_KEY = 'check:muted'

export const isMuted = async (wallet: string) => (await getRedis().sismember(MUTED_KEY, wallet)) === 1

interface Saved {
  text: string
  at: number
  pct: number
  since: number | null
  /** The token account the coins were in: balances are read from it again later. */
  account: string
}

function isSaved(v: unknown): v is Saved {
  const s = v as Saved | null
  return Boolean(s && typeof s.text === 'string' && typeof s.at === 'number' && typeof s.pct === 'number' && typeof s.account === 'string')
}

/** A mint keeps its supply at byte 36, a token account its amount at byte 64. */
const u64 = (data: Buffer | undefined, at: number) => (data && data.length >= at + 8 ? data.readBigUInt64LE(at) : BigInt(0))

/** What the wallet holds of the coin right now, and since when. Throws on RPC errors. */
export async function readHolding(mint: string, wallet: string): Promise<{ pct: number; account: string; since: number | null } | null> {
  const c = serverConnection()
  const coin = new PublicKey(mint)
  const [accounts, info] = await Promise.all([
    c.getTokenAccountsByOwner(new PublicKey(wallet), { mint: coin }),
    c.getAccountInfo(coin),
  ])
  // Only the largest account counts, so the balance shown later is of the same thing.
  const [top] = accounts.value.map((a) => ({ key: a.pubkey, amount: u64(a.account.data, 64) })).sort((a, b) => (b.amount > a.amount ? 1 : -1))
  if (!info || !top || top.amount === BigInt(0)) return null
  const history = await c.getSignaturesForAddress(top.key, { limit: SIGNATURES }).catch(() => null)
  const oldest = history && history.length < SIGNATURES ? history.filter((s) => !s.err && s.blockTime).at(-1) : null
  return {
    pct: shareOf(top.amount, u64(info.data, 36)),
    account: top.key.toBase58(),
    since: oldest ? oldest.blockTime! * 1000 : null,
  }
}

async function readBalances(mint: string, accounts: string[]): Promise<Record<string, number> | null> {
  const redis = getRedis()
  const kept = await redis.get<Record<string, number>>(heldKey(mint))
  if (kept) return kept
  try {
    const [coin, ...rest] = await serverConnection().getMultipleAccountsInfo([mint, ...accounts].map((a) => new PublicKey(a)))
    if (!coin) return null
    const supply = u64(coin.data, 36)
    const held = Object.fromEntries(accounts.map((a, i) => [a, shareOf(u64(rest[i]?.data, 64), supply)]))
    await redis.set(heldKey(mint), held, { ex: HELD_SECONDS })
    return held
  } catch (e) {
    console.error('[opinions] balances failed', e instanceof Error ? e.message : e)
    return null
  }
}

async function readSaved(mint: string): Promise<[string, Saved][]> {
  const all = (await getRedis().hgetall<Record<string, unknown>>(saidKey(mint))) ?? {}
  return Object.entries(all).filter((e): e is [string, Saved] => isSaved(e[1]))
}

export async function readOpinions(mint: string): Promise<Opinion[]> {
  const saved = (await readSaved(mint)).slice(0, OPINIONS_MAX)
  if (!saved.length) return []
  const held = await readBalances(mint, saved.map(([, s]) => s.account))
  return sortOpinions(
    saved.map(([wallet, s]) => ({
      text: s.text,
      by: shortWallet(wallet),
      at: s.at,
      pct: s.pct,
      since: s.since ?? null,
      now: held?.[s.account] ?? null,
    })),
  )
}

/** One line per wallet: a new one replaces the old. A full page makes room only for a bigger holder than its smallest. */
export async function saveOpinion(mint: string, wallet: string, entry: Saved): Promise<boolean> {
  const redis = getRedis()
  const saved = await readSaved(mint)
  if (saved.length >= OPINIONS_MAX && !saved.some(([w]) => w === wallet)) {
    const smallest = saved.reduce((a, b) => (b[1].pct < a[1].pct ? b : a))
    if (smallest[1].pct >= entry.pct) return false
    await redis.hdel(saidKey(mint), smallest[0])
  }
  await redis.hset(saidKey(mint), { [wallet]: entry })
  await redis.del(heldKey(mint))
  return true
}

export async function removeOpinion(mint: string, wallet: string): Promise<void> {
  await getRedis().hdel(saidKey(mint), wallet)
}
