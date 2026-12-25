/**
 * /api/subdomain/claim — the creator picks a subdomain for their project.
 *
 *   POST { subdomain, ownerWallet, mirror } → { ok: true } |
 *                                              { ok: false, error: 'taken' | 'invalid-format' | 'too-short' | 'too-long' | 'reserved' | 'missing-fields' | 'invalid-mirror' | 'mirror-too-large' | 'redis-unavailable' }
 *
 * Atomicity: the slug claim uses Redis SET NX. Two concurrent claimers for
 * the same slug serialise — one gets OK, the other gets null → 'taken'.
 * Only after the claim succeeds do we write the mirror, so a failed claim
 * never leaves stale public data.
 *
 * Wallet check: the caller must send `auth` — a wallet signature over
 * (action, slug, wallet, issuedAt) — verified by verifySubdomainAuth. The
 * owner wallet is public on-chain, so a bare address proves nothing.
 */

import { isHouseSlug } from '@/lib/house-coin'
import { countStep } from '@/lib/funnel'
import { NextRequest, NextResponse } from 'next/server'
import {
  addWalletSlug,
  getRedis,
  claimSubdomain,
  getProductMirror,
  isRedisConfigured,
  setProductMirror,
  validateSubdomain,
  type ProductMirror,
} from '@/lib/redis'
import { isValidMirror, keepDeployedFacts, mirrorTooLarge, stripDeployFacts } from '@/lib/mirror-merge'
import { getSbornBalance } from '@/lib/sborn-balance'
import { verifySubdomainAuth } from '@/lib/subdomain-auth-server'
import type { SubdomainAuth } from '@/lib/subdomain-auth'
import { isSbornHolder } from '@/lib/sborn'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Body {
  subdomain: string
  ownerWallet: string
  mirror: ProductMirror
  auth?: SubdomainAuth
}

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status })
}

// Fresh wallets cost nothing, so a signature alone does not stop one visitor
// from claiming hundreds of addresses.
const CLAIMS_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

function isPlausibleWallet(s: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return bad('invalid-json')
  }

  const slug = typeof body.subdomain === 'string' ? body.subdomain.trim().toLowerCase() : ''
  const ownerWallet = typeof body.ownerWallet === 'string' ? body.ownerWallet.trim() : ''
  const mirror = body.mirror
  if (!slug || !ownerWallet || !mirror) return bad('missing-fields')

  const validationError = isHouseSlug(slug) ? 'reserved' : validateSubdomain(slug)
  if (validationError) return bad(validationError)

  if (!isPlausibleWallet(ownerWallet)) return bad('invalid-wallet')

  if (mirrorTooLarge(mirror)) return bad('mirror-too-large', 413)
  if (!isValidMirror(mirror)) return bad('invalid-mirror')

  // Prove the caller controls ownerWallet before anything is written.
  const authError = verifySubdomainAuth('claim', slug, ownerWallet, body.auth)
  if (authError) return bad(authError, 401)

  try {
    const hits = await hitRateLimit(getRedis(), `subdomain-claim:${visitorKey(clientIp(req))}`, CLAIMS_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
  } catch (e) {
    console.error('[subdomain/claim] rate limit failed', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }

  let claimed: boolean
  try {
    claimed = await claimSubdomain(slug, ownerWallet)
  } catch (e) {
    console.error('[subdomain/claim] redis error', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
  if (!claimed) return bad('taken', 409)

  // Best-effort: lets the owner reopen this kit on another device.
  try {
    await addWalletSlug(ownerWallet, slug)
  } catch (e) {
    console.warn('[subdomain/claim] wallet index failed', e instanceof Error ? e.message : e)
  }

  // Snapshot holder status at claim time — used by /discover featured row.
  let ownerIsHolder = false
  try {
    const balance = await getSbornBalance(ownerWallet)
    ownerIsHolder = isSbornHolder(balance)
  } catch {
    // Non-fatal: default to non-holder, owner can Republish later to refresh.
  }

  // The client never sets the contract address or pump.fun link. A stored
  // mirror only survives here if the owner key was removed without it.
  let current: ProductMirror | null = null
  try {
    current = await getProductMirror(slug)
  } catch {
    // Treat an unreadable mirror as absent.
  }
  const merged = keepDeployedFacts(current, stripDeployFacts(mirror))

  try {
    await setProductMirror(slug, {
      ...merged,
      syncedAt: Date.now(),
      ownerIsHolder,
    })
  } catch (e) {
    // Ownership recorded but mirror write failed — surface the error so the
    // client can retry sync. We deliberately do NOT release the claim: the
    // owner already paid the friction of picking a slug, we shouldn't lose
    // it for a transient Redis hiccup.
    console.error('[subdomain/claim] mirror write failed', e instanceof Error ? e.message : e)
    return NextResponse.json(
      { ok: false, error: 'mirror-write-failed' },
      { status: 502 }
    )
  }

  await countStep('page')
  return NextResponse.json({ ok: true })
}
