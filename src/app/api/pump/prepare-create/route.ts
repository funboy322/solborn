/**
 * /api/pump/prepare-create
 *
 * Builds the unsigned deploy transaction for a claimed subdomain:
 *   { subdomain, mintPubkey, userPubkey, devBuySol? }
 *   → { txBase64, mintPubkey, name, symbol, uri, blockhash,
 *       lastValidBlockHeight, devBuySol, estimatedTokens,
 *       feeLamports, feeSol, holderDiscount }
 *
 * The SolBorn fee is decided here (0.05 SOL, half for $SBORN holders) and
 * added as the last instruction, so the client cannot change it and a failed
 * deploy takes no fee. The mint keypair never leaves the browser.
 *
 * Only the slug's owner may call it. The mint is recorded under
 * subdomain:pending-mint:<slug> for 10 minutes; if that mint already exists
 * on-chain the route records it on the mirror and answers 409
 * { error: 'already-deployed', mint } instead of building a second launch.
 */
import { NextRequest, NextResponse } from 'next/server'
import { PublicKey } from '@solana/web3.js'
import {
  getPendingMint,
  getProductMirror,
  getSubdomainOwner,
  isRedisConfigured,
  setPendingMint,
  setProductMirror,
  validateSubdomain,
} from '@/lib/redis'
import { buildLaunchTransaction } from '@/lib/pump/build-launch'
import { accountExists, serverConnection } from '@/lib/pump/server-rpc'
import { isMintAddress, pumpFunCoinUrl } from '@/lib/mint-address'
import { getTreasury, launchFeeLamports, launchFeeSol } from '@/lib/launch-fee'
import { getSbornBalance } from '@/lib/sborn-balance'
import { isSbornHolder } from '@/lib/staking'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 20

interface Body {
  subdomain: string
  mintPubkey: string
  userPubkey: string
  /** SOL amount for the initial dev-buy in the same tx. 0 = create-only. */
  devBuySol?: number
}

// Hard cap so a fat-fingered "500" cannot drain a wallet.
const MAX_DEV_BUY_SOL = 5

function bad(error: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status })
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-not-configured', 503)
  const treasury = getTreasury()
  if (!treasury) return bad('treasury-not-configured', 503)

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return bad('invalid-json')
  }

  const { mintPubkey, userPubkey } = body
  const subdomain = typeof body.subdomain === 'string' ? body.subdomain.trim().toLowerCase() : ''
  if (!subdomain || !mintPubkey || !userPubkey) return bad('missing-fields')
  const validationError = validateSubdomain(subdomain)
  if (validationError) return bad(validationError)

  const devBuySol = typeof body.devBuySol === 'number' && body.devBuySol > 0 ? body.devBuySol : 0
  if (devBuySol > MAX_DEV_BUY_SOL) return bad('dev-buy-too-large')

  let mint: PublicKey
  let user: PublicKey
  try {
    mint = new PublicKey(mintPubkey)
    user = new PublicKey(userPubkey)
  } catch {
    return bad('invalid-pubkey')
  }

  // Only the wallet that claimed the slug may launch its coin.
  let owner: string | null
  try {
    owner = await getSubdomainOwner(subdomain)
  } catch (e) {
    console.error('[pump] owner lookup failed', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
  if (!owner || owner !== user.toBase58()) return bad('not-owner', 403)

  const mirror = await getProductMirror(subdomain).catch(() => null)
  if (!mirror?.project) return bad('mirror-not-found', 404)
  const { project } = mirror

  const storedMint = project.memecoinBrief?.contractAddress
  if (storedMint) {
    return bad('already-deployed', 409, isMintAddress(storedMint) ? { mint: storedMint } : undefined)
  }

  const connection = serverConnection()

  // An earlier deploy may have landed without its post-deploy sync (closed
  // tab, confirmation timeout). If the mint we handed out exists on-chain,
  // record it and refuse to build a second launch.
  let pendingMint: string | null
  try {
    pendingMint = await getPendingMint(subdomain)
  } catch (e) {
    console.error('[pump] pending mint lookup failed', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }
  if (pendingMint) {
    let landed: boolean
    try {
      landed = await accountExists(connection, pendingMint)
    } catch (e) {
      // Cannot tell whether the last deploy landed: do not risk a second one.
      console.error('[pump] pending mint check failed', e instanceof Error ? e.message : e)
      return bad('rpc-error', 502)
    }
    if (landed) {
      const pumpFunUrl = pumpFunCoinUrl(pendingMint) ?? undefined
      try {
        await setProductMirror(subdomain, {
          ...mirror,
          project: {
            ...project,
            memecoinBrief: {
              ...(project.memecoinBrief ?? { ticker: '', vibe: '', targetCommunity: '', lore: '', edge: '' }),
              contractAddress: pendingMint,
              pumpFunUrl,
            },
          },
        })
      } catch (e) {
        console.error('[pump] recording landed mint failed', e instanceof Error ? e.message : e)
      }
      return bad('already-deployed', 409, { mint: pendingMint })
    }
  }

  const rawTicker = project.memecoinBrief?.ticker
  const ticker = typeof rawTicker === 'string' ? rawTicker.toUpperCase() : ''
  if (!ticker) return bad('ticker-missing')
  if (typeof project.name !== 'string' || !project.name) return bad('name-missing')

  const name = project.name.slice(0, 32)
  const symbol = ticker.slice(0, 10)
  const uri = `https://solborn.xyz/api/pump/metadata/${subdomain}`

  // getSbornBalance returns 0 on RPC errors, so a failed lookup charges the
  // full fee rather than blocking the deploy.
  const holderDiscount = isSbornHolder(await getSbornBalance(user.toBase58()))
  const feeLamports = launchFeeLamports(holderDiscount)

  let built
  try {
    built = await buildLaunchTransaction({
      connection,
      mint,
      user,
      name,
      symbol,
      uri,
      devBuySol,
      treasury,
      feeLamports,
    })
  } catch (e) {
    console.error('[pump] build failed', e)
    return bad('sdk-failed', 502)
  }

  // Record the mint before the client can sign, so a landed deploy is
  // recognised by the next prepare-create and by the post-deploy sync.
  try {
    await setPendingMint(subdomain, mint.toBase58())
  } catch (e) {
    console.error('[pump] recording pending mint failed', e instanceof Error ? e.message : e)
    return bad('redis-error', 502)
  }

  return NextResponse.json({
    txBase64: Buffer.from(built.tx.serialize()).toString('base64'),
    mintPubkey: mint.toBase58(),
    name,
    symbol,
    uri,
    blockhash: built.blockhash,
    lastValidBlockHeight: built.lastValidBlockHeight,
    devBuySol,
    estimatedTokens: built.estimatedTokens,
    feeLamports,
    feeSol: launchFeeSol(holderDiscount),
    holderDiscount,
  })
}
