/**
 * /api/subdomain/sync — owner pushes an updated public mirror.
 *
 *   POST { subdomain, ownerWallet, mirror } → { ok: true, contractAddress } |
 *                                              { ok: false, error: 'not-found' | 'not-owner' | ... }
 *
 * Called from the EditProductModal "Republish" button after the creator
 * tweaks anything that should be visible at <slug>.solborn.xyz. The caller
 * must send a wallet signature (`auth`), and we verify they still own the
 * slug (Redis owner record === ownerWallet)
 * before overwriting the mirror, so a stolen slug never gets repointed
 * by a different wallet.
 */

import { NextRequest, NextResponse } from 'next/server'
import {
  acquireDeployLock,
  getPendingDeploy,
  getProductMirror,
  getSubdomainOwner,
  isRedisConfigured,
  releaseDeployLock,
  setProductMirrorLocked,
  validateSubdomain,
  type ProductMirror,
} from '@/lib/redis'
import { isValidMirror, mergeIncomingMirror, mirrorTooLarge } from '@/lib/mirror-merge'
import { isTokenMint, serverConnection } from '@/lib/pump/server-rpc'
import { LOCK_RETRY_MS } from '@/lib/pump/pending-deploy'
import { getSbornBalance } from '@/lib/sborn-balance'
import { verifySubdomainAuth } from '@/lib/subdomain-auth-server'
import type { SubdomainAuth } from '@/lib/subdomain-auth'
import { isSbornHolder } from '@/lib/sborn'
import { countStep } from '@/lib/funnel'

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

  const validationError = validateSubdomain(slug)
  if (validationError) return bad(validationError)

  if (mirrorTooLarge(mirror)) return bad('mirror-too-large', 413)
  if (!isValidMirror(mirror)) return bad('invalid-mirror')

  // Prove the caller controls ownerWallet before we compare it to the stored owner.
  const authError = verifySubdomainAuth('sync', slug, ownerWallet, body.auth)
  if (authError) return bad(authError, 401)

  let owner: string | null
  try {
    owner = await getSubdomainOwner(slug)
  } catch (e) {
    console.error('[subdomain/sync] redis error', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
  if (!owner) return bad('not-found', 404)
  if (owner !== ownerWallet) return bad('not-owner', 403)

  // Refresh holder status on every republish — the owner might have bought
  // or sold tokens since their last sync, and the featured-row signal should
  // reflect "is a holder right now", not "was a holder at first claim".
  let ownerIsHolder = false
  try {
    const balance = await getSbornBalance(ownerWallet)
    ownerIsHolder = isSbornHolder(balance)
  } catch {
    // Non-fatal: default to non-holder.
  }

  // Same lock as prepare-create, so this write cannot overwrite an address
  // prepare-create just recorded from a stale read.
  let lock: string | null
  try {
    lock = await acquireDeployLock(slug)
  } catch (e) {
    console.error('[subdomain/sync] lock failed', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
  if (!lock) {
    // 'busy', not prepare's 'deploy-pending': the client shows a different message.
    return NextResponse.json({ ok: false, error: 'busy', retryInMs: LOCK_RETRY_MS }, { status: 409 })
  }
  try {
    return await writeLocked(slug, owner, mirror, ownerIsHolder, lock)
  } finally {
    await releaseDeployLock(slug, lock).catch((e) =>
      console.warn('[subdomain/sync] lock release failed', e instanceof Error ? e.message : e),
    )
  }
}

async function writeLocked(
  slug: string,
  owner: string,
  mirror: ProductMirror,
  ownerIsHolder: boolean,
  lock: string,
): Promise<NextResponse> {
  // A stale device must not erase what is already on-chain, and no device
  // may invent a contract address: only the mint prepare-create recorded for
  // this slug is accepted, once it exists on-chain.
  let current: ProductMirror | null
  try {
    current = await getProductMirror(slug)
  } catch (e) {
    // Writing without the stored mirror could erase a recorded address.
    console.error('[subdomain/sync] mirror read failed', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
  let pendingMint: string | null = null
  try {
    const pending = await getPendingDeploy(slug)
    // A record left by a previous owner of the slug is ignored.
    pendingMint = pending && pending.owner === owner ? pending.mint : null
  } catch {
    // No record means no client-sent address is accepted.
  }
  let merged: ProductMirror
  try {
    merged = await mergeIncomingMirror(current, mirror, {
      pendingMint,
      mintExists: (mint) => isTokenMint(serverConnection(), mint),
    })
  } catch (e) {
    // RPC failure while checking the new mint: report it so the client keeps
    // its Republish button instead of saving a page without the address.
    console.error('[subdomain/sync] mint check failed', e instanceof Error ? e.message : e)
    return bad('rpc-error', 502)
  }

  // Written only while the lock is still ours, so a slow sync cannot land
  // on top of an address prepare-create recorded after the lock expired.
  let written: boolean
  try {
    written = await setProductMirrorLocked(slug, lock, {
      ...merged,
      syncedAt: Date.now(),
      ownerIsHolder,
    })
  } catch (e) {
    console.error('[subdomain/sync] mirror write failed', e instanceof Error ? e.message : e)
    return bad('mirror-write-failed', 502)
  }
  if (!written) return bad('lock-lost', 502)

  // The first sync that carries a real mint is the launch itself.
  const was = current?.project?.memecoinBrief?.contractAddress
  const now = merged.project.memecoinBrief?.contractAddress
  if (now && now !== was) await countStep('launched')

  return NextResponse.json({
    ok: true,
    contractAddress: merged.project.memecoinBrief?.contractAddress ?? null,
  })
}
