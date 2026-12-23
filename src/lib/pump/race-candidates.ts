/**
 * Coins for a race round: pump.fun coins trading right now, still on their
 * bonding curve, on the standard SOL curve, with a short printable name that
 * Llama Guard calls safe.
 *
 * Where they come from: Helius' parsed transaction history for the pump.fun
 * program (the newest few hundred transactions, a few seconds of trading),
 * then one getMultipleAccountsInfo for the curves and one getAssetBatch for
 * names. Needs an api-key in HELIUS_RPC_URL (or the public Helius variable).
 */

import { getCloudflareContext } from '@opennextjs/cloudflare'
import { cleanCoinText, looksStandard, type Candidate } from '@/lib/race'
import { readCoinStatsFresh } from './coin-stats-server'
import { RPC_TIMEOUT_MS } from './server-rpc'

const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const PAGES = 8
/** How many coins go through the name check; pairs are made from the ones that pass. */
const SHORTLIST = 16
const MIN_PROGRESS = 3
const MAX_PROGRESS = 85
const GUARD_MODEL = '@cf/meta/llama-guard-3-8b'

interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<{ response?: unknown }>
}

function heliusRpcUrl(): string | null {
  const url = process.env.HELIUS_RPC_URL ?? process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET
  return url && /api-key=/.test(url) ? url : null
}

function heliusKey(url: string): string | null {
  return url.match(/api-key=([^&]+)/)?.[1] ?? null
}

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(RPC_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

/** Mints traded in the newest pump.fun transactions, most traded first. */
async function activeMints(key: string): Promise<string[]> {
  const counts = new Map<string, number>()
  let before = ''
  for (let page = 0; page < PAGES; page++) {
    const txs = await getJson(
      `https://api-mainnet.helius-rpc.com/v0/addresses/${PUMP_PROGRAM}/transactions?api-key=${key}&limit=100${before}`,
    )
    if (!Array.isArray(txs) || txs.length === 0) break
    for (const tx of txs as { tokenTransfers?: { mint?: unknown }[] }[]) {
      for (const t of tx.tokenTransfers ?? []) {
        if (typeof t.mint === 'string' && t.mint.endsWith('pump')) counts.set(t.mint, (counts.get(t.mint) ?? 0) + 1)
      }
    }
    const last = (txs[txs.length - 1] as { signature?: unknown }).signature
    if (typeof last !== 'string') break
    before = `&before=${last}`
  }
  return [...counts].sort((x, y) => y[1] - x[1]).map(([mint]) => mint)
}

/** Name and symbol from Helius DAS, keyed by mint. */
async function coinNames(rpcUrl: string, mints: string[]): Promise<Map<string, { name: string; symbol: string }>> {
  const out = new Map<string, { name: string; symbol: string }>()
  if (mints.length === 0) return out
  const body = await getJson(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'race', method: 'getAssetBatch', params: { ids: mints } }),
  })
  const assets = (body as { result?: unknown }).result
  if (!Array.isArray(assets)) return out
  for (const a of assets as { id?: unknown; content?: { metadata?: { name?: unknown; symbol?: unknown } } }[]) {
    if (!a || typeof a.id !== 'string') continue
    const name = cleanCoinText(a.content?.metadata?.name, 32)
    const symbol = cleanCoinText(a.content?.metadata?.symbol, 12)?.replace(/^\$/, '')
    if (name && symbol) out.set(a.id, { name, symbol })
  }
  return out
}

async function guard(): Promise<AiBinding | null> {
  try {
    const { env } = await getCloudflareContext({ async: true })
    return (env as unknown as { AI?: AiBinding }).AI ?? null
  } catch {
    return null
  }
}

/** True only when Llama Guard answers "safe"; any failure counts as unsafe. */
async function nameIsSafe(ai: AiBinding, c: { name: string; symbol: string }): Promise<boolean> {
  try {
    const out = await ai.run(GUARD_MODEL, {
      messages: [{ role: 'user', content: `A memecoin called "${c.name}", ticker ${c.symbol}.` }],
    })
    return typeof out?.response === 'string' && out.response.trim().toLowerCase().startsWith('safe')
  } catch {
    return false
  }
}

/** Coins fit to race, most traded first. Throws when Helius or the RPC fails. */
export async function findRaceCandidates(): Promise<Candidate[]> {
  const rpcUrl = heliusRpcUrl()
  const key = rpcUrl ? heliusKey(rpcUrl) : null
  const ai = await guard()
  if (!rpcUrl || !key || !ai) return []

  const mints = (await activeMints(key)).slice(0, 100)
  const stats = await readCoinStatsFresh(mints)
  const onCurve = mints.filter((m) => {
    const s = stats.get(m)
    return (
      s && !s.graduated && s.progressPct >= MIN_PROGRESS && s.progressPct <= MAX_PROGRESS && looksStandard(s.progressPct, s.marketCapSol)
    )
  })
  const names = await coinNames(rpcUrl, onCurve)
  const seenSymbols = new Set<string>()
  const shortlist: Candidate[] = []
  for (const mint of onCurve) {
    const n = names.get(mint)
    if (!n || seenSymbols.has(n.symbol.toUpperCase())) continue
    seenSymbols.add(n.symbol.toUpperCase())
    shortlist.push({ mint, ...n, progressPct: stats.get(mint)!.progressPct })
    if (shortlist.length >= SHORTLIST) break
  }
  const safe = await Promise.all(shortlist.map((c) => nameIsSafe(ai, c)))
  return shortlist.filter((_, i) => safe[i])
}
