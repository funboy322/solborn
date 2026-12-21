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
 */
import { NextRequest, NextResponse } from 'next/server'
import { Connection, PublicKey } from '@solana/web3.js'
import { getProductMirror, isRedisConfigured } from '@/lib/redis'
import { buildLaunchTransaction } from '@/lib/pump/build-launch'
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

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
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

  const { subdomain, mintPubkey, userPubkey } = body
  if (!subdomain || !mintPubkey || !userPubkey) return bad('missing-fields')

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

  const mirror = await getProductMirror(subdomain).catch(() => null)
  if (!mirror) return bad('mirror-not-found', 404)
  const { project } = mirror

  const ticker = project.memecoinBrief?.ticker?.toUpperCase()
  if (!ticker) return bad('ticker-missing')
  if (project.memecoinBrief?.contractAddress) return bad('already-deployed', 409)

  const name = project.name.slice(0, 32)
  const symbol = ticker.slice(0, 10)
  const uri = `https://solborn.xyz/api/pump/metadata/${subdomain}`

  // getSbornBalance returns 0 on RPC errors, so a failed lookup charges the
  // full fee rather than blocking the deploy.
  const holderDiscount = isSbornHolder(await getSbornBalance(user.toBase58()))
  const feeLamports = launchFeeLamports(holderDiscount)

  const rpcUrl =
    process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET ??
    process.env.HELIUS_RPC_URL ??
    'https://api.mainnet-beta.solana.com'
  const connection = new Connection(rpcUrl, 'confirmed')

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
