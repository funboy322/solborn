/**
 * An address's transactions, oldest or newest first, read whole in one call
 * (Helius getTransactionsForAddress). Failed ones are left out by Helius, so a
 * busy coin's thousands of failed bot tries cost nothing here.
 */

import type { ParsedTx } from '@/lib/check'
import { heliusRpcUrl } from './server-rpc'

const READ_MS = 8_000
/** Helius answers only so many calls a second: a refused one waits and asks again. */
const WAITS_MS = [500, 1200]

interface TokenBalance {
  accountIndex?: number
  mint?: string
  owner?: string
  uiTokenAmount?: { amount?: string }
}

/** The parts of a raw transaction the site reads. */
export interface RawTx {
  blockTime?: number | null
  transaction?: {
    signatures?: string[]
    message?: { accountKeys?: { pubkey?: string; signer?: boolean }[]; instructions?: { programId?: string }[] }
  }
  meta?: {
    err?: unknown
    preBalances?: number[]
    postBalances?: number[]
    preTokenBalances?: TokenBalance[] | null
    postTokenBalances?: TokenBalance[] | null
    innerInstructions?: { instructions?: { programId?: string }[] }[] | null
  } | null
}

export async function addressTxs(address: string, order: 'asc' | 'desc', limit: number, waits = WAITS_MS): Promise<RawTx[]> {
  const rpc = heliusRpcUrl()
  if (!rpc) throw new Error('no-helius-key')
  const res = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTransactionsForAddress',
      params: [
        address,
        { sortOrder: order, limit, transactionDetails: 'full', encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, filters: { status: 'succeeded' } },
      ],
    }),
    signal: AbortSignal.timeout(READ_MS),
  })
  if (res.status === 429 && waits.length) {
    await new Promise((r) => setTimeout(r, waits[0]))
    return addressTxs(address, order, limit, waits.slice(1))
  }
  if (!res.ok) throw new Error(`history HTTP ${res.status}`)
  const body = (await res.json()) as { result?: { data?: RawTx[] }; error?: { message?: string } }
  if (!body.result?.data) throw new Error(body.error?.message ?? 'history answer')
  return body.result.data
}

/** The same transaction as balance changes, the shape check.ts reads. */
export function asParsed(tx: RawTx): ParsedTx {
  const keys = tx.transaction?.message?.accountKeys ?? []
  const { preBalances: pre = [], postBalances: post = [], preTokenBalances, postTokenBalances, innerInstructions } = tx.meta ?? {}
  const amount = (b?: TokenBalance) => BigInt(/^\d+$/.test(b?.uiTokenAmount?.amount ?? '') ? b!.uiTokenAmount!.amount! : '0')
  const at = (list: TokenBalance[] | null | undefined, i: number) => list?.find((b) => b.accountIndex === i)
  return {
    signature: tx.transaction?.signatures?.[0],
    timestamp: tx.blockTime ?? undefined,
    feePayer: keys[0]?.pubkey,
    transactionError: tx.meta?.err ?? null,
    instructions: [
      ...(tx.transaction?.message?.instructions ?? []),
      ...(innerInstructions ?? []).flatMap((i) => i.instructions ?? []),
    ].map(({ programId }) => ({ programId })),
    accountData: keys.map((k, i) => {
      // An account opened or closed here is missing from one of the two lists.
      const [was, is] = [at(preTokenBalances, i), at(postTokenBalances, i)]
      const change = amount(is) - amount(was)
      const held = is ?? was
      return {
        account: k.pubkey,
        nativeBalanceChange: (post[i] ?? 0) - (pre[i] ?? 0),
        tokenBalanceChanges: held && change !== BigInt(0) ? [{ userAccount: held.owner, mint: held.mint, rawTokenAmount: { tokenAmount: change.toString() } }] : [],
      }
    }),
  }
}
