/**
 * /api/bring — a page, a pet and a house for a coin launched on pump.fun
 * without SolBorn.
 *
 *   GET  ?mint=<address>  → BringPreview (public chain data, no wallet)
 *   POST { mint, subdomain, ownerWallet, tagline?, withoutPicture?, auth }
 *        → { ok: true, subdomain, mirror, pictureRefused }
 *   errors: { ok: false, error, subdomain? }
 *
 * Who may bring a coin: only the wallet its pump.fun curve names as creator,
 * read from Solana here. `auth` proves the caller holds that wallet. Name,
 * ticker, description and picture come from the chain and pump.fun, never
 * from the request; the creator adds one line of their own.
 */

import { NextRequest, NextResponse } from 'next/server'
import { TAGLINE_MAX, broughtKit, cleanChainText, type BringPreview, type ChainCoin } from '@/lib/bring'
import { claimAuthError } from '@/lib/claim-auth'
import { newImageId } from '@/lib/coin-image'
import { imageBackend, saveCoinImage, uploadIsSafe } from '@/lib/coin-image-store'
import { countStep } from '@/lib/funnel'
import { HOUSE_SLUG, isHouseSlug } from '@/lib/house-coin'
import { kitMirror, newKitId } from '@/lib/kit'
import { isMintAddress } from '@/lib/mint-address'
import { readChainCoin, readPumpPicture } from '@/lib/pump/chain-coin'
import { readCurveFresh } from '@/lib/pump/coin-stats-server'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import {
  addWalletSlug,
  claimSubdomain,
  getProductMirror,
  getProductMirrorsBatch,
  getRedis,
  getSubdomainOwner,
  getSubdomainOwnersBatch,
  getWalletSlugs,
  isRedisConfigured,
  setProductMirror,
  validateSubdomain,
  type ProductMirror,
} from '@/lib/redis'
import { SBORN_TOKEN_ADDRESS, isSbornHolder } from '@/lib/sborn'
import { getSbornBalance } from '@/lib/sborn-balance'
import type { SubdomainAuth } from '@/lib/subdomain-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const LOOKS_PER_HOUR = 60
const BRINGS_PER_HOUR = 10
const HOUR_MS = 60 * 60 * 1000
const LOCK_SECONDS = 60

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error, ...extra }, { status })
}

const logged = (what: string, e: unknown) => console.error(`[bring] ${what}`, e instanceof Error ? e.message : e)

/**
 * The page this coin already has. A launch from SolBorn is signed by the
 * creator's wallet, so looking through that wallet's pages finds those too.
 */
async function pageOf(mint: string, creator: string): Promise<string | null> {
  if (mint === SBORN_TOKEN_ADDRESS) return HOUSE_SLUG
  const slugs = await getWalletSlugs(creator)
  const [mirrors, owners] = await Promise.all([getProductMirrorsBatch(slugs), getSubdomainOwnersBatch(slugs)])
  const i = mirrors.findIndex((m, n) => owners[n] === creator && m?.project?.memecoinBrief?.contractAddress === mint)
  return i >= 0 ? slugs[i] : null
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)
  const mint = req.nextUrl.searchParams.get('mint')?.trim() ?? ''
  if (!isMintAddress(mint)) return bad('mint-invalid')

  try {
    const hits = await hitRateLimit(getRedis(), `bring-look:${visitorKey(clientIp(req))}`, LOOKS_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
  } catch (e) {
    logged('rate limit failed', e)
    return bad('redis-error', 502)
  }

  let curve: Awaited<ReturnType<typeof readCurveFresh>>
  let coin: ChainCoin | null
  try {
    ;[curve, coin] = await Promise.all([readCurveFresh(mint), readChainCoin(mint)])
  } catch (e) {
    logged('chain read failed', e)
    return bad('rpc-error', 502)
  }
  if (!curve) return bad('not-pump', 404)
  if (!coin) return bad('coin-nameless', 404)

  try {
    const preview: BringPreview = { ...coin, mint, ...curve, subdomain: await pageOf(mint, curve.creator) }
    return NextResponse.json(preview)
  } catch (e) {
    logged('page lookup failed', e)
    return bad('redis-error', 502)
  }
}

interface Body {
  mint?: unknown
  subdomain?: unknown
  ownerWallet?: unknown
  tagline?: unknown
  withoutPicture?: unknown
  auth?: SubdomainAuth
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)
  const body = (await req.json().catch(() => null)) as Body | null
  if (!body) return bad('invalid-json')

  const mint = typeof body.mint === 'string' ? body.mint.trim() : ''
  const slug = typeof body.subdomain === 'string' ? body.subdomain.trim().toLowerCase() : ''
  const wallet = typeof body.ownerWallet === 'string' ? body.ownerWallet.trim() : ''
  if (!isMintAddress(mint)) return bad('mint-invalid')
  if (!isMintAddress(wallet)) return bad('invalid-wallet')
  const slugError = isHouseSlug(slug) ? 'reserved' : validateSubdomain(slug)
  if (slugError) return bad(slugError)

  const authError = claimAuthError(slug, wallet, body.auth)
  if (authError) return bad(authError, 401)

  const redis = getRedis()
  const lock = `bring:lock:${mint}`
  try {
    const hits = await hitRateLimit(redis, `bring:${visitorKey(clientIp(req))}`, BRINGS_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
    // One request per coin at a time, so two tabs can't give it two pages.
    if ((await redis.set(lock, 1, { nx: true, ex: LOCK_SECONDS })) !== 'OK') return bad('busy', 409)
  } catch (e) {
    logged('lock failed', e)
    return bad('redis-error', 502)
  }

  try {
    return await bring({
      mint,
      slug,
      wallet,
      tagline: cleanChainText(body.tagline, TAGLINE_MAX),
      withoutPicture: body.withoutPicture === true,
    })
  } catch (e) {
    logged('failed', e)
    return bad('redis-error', 502)
  } finally {
    await redis.del(lock).catch(() => {})
  }
}

/** The checked request. Throws only when Redis fails. */
async function bring(input: { mint: string; slug: string; wallet: string; tagline: string; withoutPicture: boolean }) {
  const { mint, slug, wallet, tagline } = input

  let curve: Awaited<ReturnType<typeof readCurveFresh>>
  let coin: ChainCoin | null
  try {
    curve = await readCurveFresh(mint)
    if (!curve) return bad('not-pump', 404)
    if (curve.creator !== wallet) return bad('not-creator', 403)
    coin = await readChainCoin(mint)
  } catch (e) {
    logged('chain read failed', e)
    return bad('rpc-error', 502)
  }
  if (!coin) return bad('coin-nameless', 404)

  const page = await pageOf(mint, wallet)
  if (page) return bad('already-here', 409, { subdomain: page })

  // An address this wallet holds with nothing on it is what a failed try leaves behind: go on with it.
  const owner = await getSubdomainOwner(slug)
  if (owner && !(owner === wallet && !(await getProductMirror(slug)))) return bad('taken', 409)

  // Everything that can fail outside Redis comes before the address is claimed.
  let imageId: string | undefined
  let pictureRefused = false
  if (!input.withoutPicture) {
    try {
      const backend = await imageBackend()
      if (!backend) throw new Error('no image backend')
      const picture = await readPumpPicture(mint)
      if (await uploadIsSafe(backend, picture)) {
        imageId = newImageId()
        await saveCoinImage(backend, imageId, picture, 'pump.fun')
      } else {
        pictureRefused = true
      }
    } catch (e) {
      logged('picture failed', e)
      return bad('picture-failed', 502)
    }
  }

  const ownerIsHolder = await getSbornBalance(wallet).then(isSbornHolder, () => false)

  if (!owner && !(await claimSubdomain(slug, wallet))) return bad('taken', 409)
  await addWalletSlug(wallet, slug)

  const kit = broughtKit({ id: newKitId(), coin, mint, tagline, imageId, now: Date.now() })
  const base = kitMirror({ ...kit, subdomain: slug }, wallet)
  const mirror: ProductMirror = {
    ...base,
    ownerIsHolder,
    project: { ...base.project, memecoinBrief: { ...base.project.memecoinBrief!, brought: true } },
  }
  await setProductMirror(slug, mirror)
  await countStep('brought')
  return NextResponse.json({ ok: true, subdomain: slug, mirror, pictureRefused })
}
