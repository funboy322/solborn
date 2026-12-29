/**
 * /api/nft/pet/<slug>: what wallets read about a coin's pet NFT. The address
 * is written into the NFTs, so it must keep working. The stage is the coin's
 * live one; if Solana can't be read, the last one seen.
 */

import { NextResponse } from 'next/server'
import { isHouseSlug } from '@/lib/house-coin'
import { betaNumber } from '@/lib/pet/beta'
import { petCoin } from '@/lib/pet/pet-nft'
import { petNftJson } from '@/lib/pet/pet-nft-art'
import type { PetStage } from '@/lib/pet/sprite'
import { petStage } from '@/lib/pet/state'
import { getCoinStatsBatch } from '@/lib/pump/coin-stats-server'
import { getRedis, isRedisConfigured, validateSubdomain } from '@/lib/redis'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string }>
}

const err = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function GET(_req: Request, { params }: Props) {
  const { slug } = await params
  if (!isHouseSlug(slug) && validateSubdomain(slug)) return err('not-found', 404)
  if (!isRedisConfigured()) return err('unavailable', 503)
  try {
    const coin = await petCoin(slug)
    if (!coin) return err('not-found', 404)
    const seen = `petnft:stage:${slug}`
    const [stats, beta] = await Promise.all([
      getCoinStatsBatch([coin.mint]),
      isHouseSlug(slug) || coin.brought ? null : betaNumber(slug),
    ])
    const live = stats[coin.mint]
    const stage = live ? petStage(true, live) : await getRedis().get<PetStage>(seen)
    if (!stage) return err('unavailable', 503)
    if (live) await getRedis().set(seen, stage).catch(() => null)
    return NextResponse.json(petNftJson({ slug, ticker: coin.ticker, stage, beta }), {
      headers: { 'Cache-Control': 'public, max-age=60', 'Access-Control-Allow-Origin': '*' },
    })
  } catch (e) {
    console.error('[pet-nft] description failed', e instanceof Error ? e.message : e)
    return err('unavailable', 503)
  }
}
