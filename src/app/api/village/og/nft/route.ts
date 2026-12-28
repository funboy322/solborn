/**
 * /api/village/og/nft — an OG hat as an NFT in its owner's wallet.
 *
 *   GET  → OgNftStatus
 *   POST { action: 'prepare' } → { txBase64 }     unsigned; the wallet signs first
 *   POST { action: 'send', txBase64 } → { signature }
 *   errors: 'off' | 'signed-out' | 'no-number' | 'already-minted' | 'not-enough-sol'
 *     | 'would-fail' | 'bad-request' | 'bad-transaction' | 'wallet-changed-tx'
 *     | 'wallet-not-signed' | 'expired' | 'rate-limited' | 'unavailable'
 *
 * The number comes from the wallet signed in on /pet, never from the request.
 * Off until OG_NFT_SECRET is set (scripts/og-nft-setup.ts).
 */

import { NextRequest, NextResponse } from 'next/server'
import { PublicKey, type Connection } from '@solana/web3.js'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { sessionWallet } from '@/lib/pet/wallet-session'
import { serverConnection } from '@/lib/pump/server-rpc'
import { simulationError } from '@/lib/pump/cosign'
import { ogNumberOf } from '@/lib/village/og-store'
import type { OgNftStatus } from '@/lib/village/og-hat'
import { CORE_PROGRAM_ID, cosignHat, hatTx, ogKeys, type OgKeys } from '@/lib/village/og-nft'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })
/** A transaction is at most 1232 bytes, 1644 characters in base64. */
const MAX_BASE64 = 1700

async function isMinted(connection: Connection, keys: OgKeys, n: number): Promise<boolean> {
  const info = await connection.getAccountInfo(keys.hat(n).publicKey)
  return Boolean(info?.owner.equals(CORE_PROGRAM_ID))
}

export async function GET(req: NextRequest) {
  const status = (s: OgNftStatus) => NextResponse.json(s)
  if (!isRedisConfigured()) return status({ state: 'off' })
  try {
    const keys = await ogKeys()
    if (!keys) return status({ state: 'off' })
    const wallet = await sessionWallet(req)
    if (!wallet) return status({ state: 'signed-out' })
    const number = await ogNumberOf(wallet)
    if (!number) return status({ state: 'no-number' })
    const address = keys.hat(number).publicKey.toBase58()
    return status({ state: (await isMinted(serverConnection(), keys, number)) ? 'minted' : 'ready', number, wallet, address })
  } catch (e) {
    console.error('[og-nft] read failed', e instanceof Error ? e.message : e)
    return err('unavailable', 503)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('off', 503)
  const body = (await req.json().catch(() => null)) as { action?: unknown; txBase64?: unknown } | null
  const signed = body?.txBase64
  const sending = body?.action === 'send'
  if (!sending && body?.action !== 'prepare') return err('bad-request')
  if (sending && (typeof signed !== 'string' || !signed || signed.length > MAX_BASE64)) return err('bad-request')
  try {
    const keys = await ogKeys()
    if (!keys) return err('off', 503)
    const hits = await hitRateLimit(getRedis(), `village:og-nft:${visitorKey(clientIp(req))}`, 30, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const wallet = await sessionWallet(req)
    if (!wallet) return err('signed-out', 401)
    const number = await ogNumberOf(wallet)
    if (!number) return err('no-number', 403)
    const connection = serverConnection()
    if (await isMinted(connection, keys, number)) return err('already-minted', 409)

    if (!sending) {
      const { blockhash } = await connection.getLatestBlockhash('confirmed')
      const tx = hatTx(keys, number, new PublicKey(wallet), blockhash)
      const { value } = await connection.simulateTransaction(tx, { sigVerify: false })
      if (value.err) {
        const why = simulationError(value.err, value.logs)
        if (why === 'would-fail') console.error('[og-nft] mint would fail', JSON.stringify(value.err), value.logs?.slice(-4))
        return err(why, 422)
      }
      return NextResponse.json({ txBase64: Buffer.from(tx.serialize()).toString('base64') })
    }

    const checked = cosignHat(keys, number, wallet, signed as string)
    if ('error' in checked) return err(checked.error, 422)
    try {
      const signature = await connection.sendRawTransaction(checked.tx.serialize(), { maxRetries: 5 })
      return NextResponse.json({ signature })
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      if (/blockhash not found/i.test(why)) return err('expired', 410)
      console.error('[og-nft] send failed', why)
      return err(simulationError(why, null), 422)
    }
  } catch (e) {
    console.error('[og-nft] mint failed', e instanceof Error ? e.message : e)
    return err('unavailable', 503)
  }
}
