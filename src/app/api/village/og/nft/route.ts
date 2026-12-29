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
import type { Connection } from '@solana/web3.js'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { sessionWallet } from '@/lib/pet/wallet-session'
import { serverConnection } from '@/lib/pump/server-rpc'
import { mintRequest, prepareMint, sendMint } from '@/lib/core-mint-server'
import { ogNumberOf } from '@/lib/village/og-store'
import type { OgNftStatus } from '@/lib/village/og-hat'
import { CORE_PROGRAM_ID, hatMint, ogKeys, type OgKeys } from '@/lib/village/og-nft'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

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
  const asked = mintRequest(await req.json().catch(() => null))
  if (!asked) return err('bad-request')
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

    const mint = hatMint(keys, number)
    return asked.sending ? await sendMint(connection, mint, wallet, asked.txBase64) : await prepareMint(connection, mint, wallet)
  } catch (e) {
    console.error('[og-nft] mint failed', e instanceof Error ? e.message : e)
    return err('unavailable', 503)
  }
}
