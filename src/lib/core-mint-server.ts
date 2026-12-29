/** The two steps of minting an NFT, for the hat and pet routes. Each returns the route's answer. */

import { NextResponse } from 'next/server'
import { PublicKey, type Connection } from '@solana/web3.js'
import { cosignMint, mintTx, type Mint } from '@/lib/core-nft'
import { simulationError } from '@/lib/pump/cosign'

/** A transaction is at most 1232 bytes, 1644 characters in base64. */
const MAX_BASE64 = 1700

const err = (error: string, status: number) => NextResponse.json({ error }, { status })

export type MintRequest = { sending: false } | { sending: true; txBase64: string }

/** { action: 'prepare' } or { action: 'send', txBase64 }; null for anything else. */
export function mintRequest(body: unknown): MintRequest | null {
  const { action, txBase64 } = (body ?? {}) as { action?: unknown; txBase64?: unknown }
  if (action === 'prepare') return { sending: false }
  if (action !== 'send' || typeof txBase64 !== 'string' || !txBase64 || txBase64.length > MAX_BASE64) return null
  return { sending: true, txBase64 }
}

/** The unsigned transaction, if it would work. The wallet signs it first. */
export async function prepareMint(connection: Connection, mint: Mint, owner: string): Promise<NextResponse> {
  const { blockhash } = await connection.getLatestBlockhash('confirmed')
  const tx = mintTx(mint, new PublicKey(owner), blockhash)
  const { value } = await connection.simulateTransaction(tx, { sigVerify: false })
  if (value.err) {
    const why = simulationError(value.err, value.logs)
    if (why === 'would-fail') console.error('[core-nft] mint would fail', JSON.stringify(value.err), value.logs?.slice(-4))
    return err(why, 422)
  }
  return NextResponse.json({ txBase64: Buffer.from(tx.serialize()).toString('base64') })
}

/** Checks what the wallet signed, adds our signatures and sends it. */
export async function sendMint(connection: Connection, mint: Mint, owner: string, signed: string): Promise<NextResponse> {
  const checked = cosignMint(mint, owner, signed)
  if ('error' in checked) return err(checked.error, 422)
  try {
    const signature = await connection.sendRawTransaction(checked.tx.serialize(), { maxRetries: 5 })
    return NextResponse.json({ signature })
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e)
    if (/blockhash not found/i.test(why)) return err('expired', 410)
    console.error('[core-nft] send failed', why)
    return err(simulationError(why, null), 422)
  }
}
