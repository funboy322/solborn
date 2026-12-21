/**
 * GET /api/kits/by-wallet?wallet=<base58> → { kits: { subdomain, mirror }[] }
 *
 * The kits a wallet has claimed, newest sync first. Mirrors are public pages
 * already, so reading them needs no signature.
 * errors: { error: 'redis-unavailable' | 'invalid-wallet' | 'redis-error' }
 */

import { NextRequest, NextResponse } from 'next/server'
import { PublicKey } from '@solana/web3.js'
import {
  getProductMirrorsBatch,
  getSubdomainOwnersBatch,
  getWalletSlugs,
  isRedisConfigured,
} from '@/lib/redis'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_KITS = 50

function bad(error: string, status: number) {
  return NextResponse.json({ error }, { status })
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)

  const wallet = req.nextUrl.searchParams.get('wallet')?.trim() ?? ''
  try {
    if (!wallet) throw new Error('empty')
    new PublicKey(wallet)
  } catch {
    return bad('invalid-wallet', 400)
  }

  try {
    const slugs = (await getWalletSlugs(wallet)).slice(0, MAX_KITS)
    const [mirrors, owners] = await Promise.all([
      getProductMirrorsBatch(slugs),
      getSubdomainOwnersBatch(slugs),
    ])
    const kits = slugs
      .map((subdomain, i) => ({ subdomain, mirror: mirrors[i] }))
      .filter((_, i) => owners[i] === wallet && mirrors[i] !== null)
      .sort((a, b) => (b.mirror?.syncedAt ?? 0) - (a.mirror?.syncedAt ?? 0))
    return NextResponse.json({ kits })
  } catch (e) {
    console.error('[kits/by-wallet] redis error', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
}
