/**
 * /api/pet/<subdomain>/nft: a coin's pet as an NFT in its creator's wallet.
 *
 *   GET  → PetNftStatus
 *   POST { action: 'prepare' } → { txBase64 }     unsigned; the wallet signs first
 *   POST { action: 'send', txBase64 } → { signature }
 *   errors: 'off' | 'signed-out' | 'not-launched' | 'not-yours' | 'already-minted'
 *     | 'not-enough-sol' | 'would-fail' | 'bad-request' | 'bad-transaction'
 *     | 'wallet-changed-tx' | 'wallet-not-signed' | 'expired' | 'rate-limited' | 'unavailable'
 *
 * Only the wallet that the coin's own bonding curve names as its creator can
 * take the pet, whoever owns the page. Off until the collection is on Solana
 * (scripts/og-nft-setup.ts create-pets).
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured, validateSubdomain } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { isHouseSlug } from '@/lib/house-coin'
import { mintRequest, prepareMint, sendMint } from '@/lib/core-mint-server'
import { CORE_PROGRAM_ID, type Mint } from '@/lib/core-nft'
import { petCoin, petKeys, petMint, rememberMinted } from '@/lib/pet/pet-nft'
import type { PetNftStatus } from '@/lib/pet/pet-nft-status'
import { sessionWallet } from '@/lib/pet/wallet-session'
import { readCurveFresh } from '@/lib/pump/coin-stats-server'
import { serverConnection } from '@/lib/pump/server-rpc'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface RouteProps {
  params: Promise<{ subdomain: string }>
}

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

type Standing =
  | { state: Exclude<PetNftStatus['state'], 'ready' | 'minted'> }
  | { state: 'ready' | 'minted'; wallet: string; mint: Mint }

async function standing(req: NextRequest, slug: string): Promise<Standing> {
  const keys = await petKeys()
  if (!keys) return { state: 'off' }
  const wallet = await sessionWallet(req)
  if (!wallet) return { state: 'signed-out' }
  const coin = isHouseSlug(slug) || !validateSubdomain(slug) ? await petCoin(slug) : null
  if (!coin) return { state: 'not-launched' }
  const mint = await petMint(keys, coin)
  const [curve, [collection, asset]] = await Promise.all([
    readCurveFresh(coin.mint),
    serverConnection().getMultipleAccountsInfo([keys.collection.publicKey, mint.asset.publicKey]),
  ])
  if (!collection?.owner.equals(CORE_PROGRAM_ID)) return { state: 'off' }
  if (curve?.creator !== wallet) return { state: 'not-yours' }
  if (!asset?.owner.equals(CORE_PROGRAM_ID)) return { state: 'ready', wallet, mint }
  await rememberMinted(coin.mint, mint.asset.publicKey.toBase58())
  return { state: 'minted', wallet, mint }
}

export async function GET(req: NextRequest, { params }: RouteProps) {
  if (!isRedisConfigured()) return NextResponse.json({ state: 'off' } satisfies PetNftStatus)
  try {
    const s = await standing(req, (await params).subdomain)
    const status: PetNftStatus = 'mint' in s ? { state: s.state, wallet: s.wallet, address: s.mint.asset.publicKey.toBase58() } : s
    return NextResponse.json(status)
  } catch (e) {
    console.error('[pet-nft] read failed', e instanceof Error ? e.message : e)
    return err('unavailable', 503)
  }
}

const REFUSED = { off: 503, 'signed-out': 401, 'not-launched': 404, 'not-yours': 403 } as const

export async function POST(req: NextRequest, { params }: RouteProps) {
  if (!isRedisConfigured()) return err('off', 503)
  const asked = mintRequest(await req.json().catch(() => null))
  if (!asked) return err('bad-request')
  try {
    const hits = await hitRateLimit(getRedis(), `pet-nft:${visitorKey(clientIp(req))}`, 30, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const s = await standing(req, (await params).subdomain)
    if (!('mint' in s)) return err(s.state, REFUSED[s.state])
    if (s.state === 'minted') return err('already-minted', 409)
    const connection = serverConnection()
    return asked.sending ? await sendMint(connection, s.mint, s.wallet, asked.txBase64) : await prepareMint(connection, s.mint, s.wallet)
  } catch (e) {
    console.error('[pet-nft] mint failed', e instanceof Error ? e.message : e)
    return err('unavailable', 503)
  }
}
