/**
 * /api/pump/prepare-create
 *
 * Builds the deploy transaction for a claimed subdomain:
 *   { subdomain, userPubkey, devBuySol?, auth }
 *   → { txBase64, mintPubkey, name, symbol, uri, blockhash,
 *       lastValidBlockHeight, devBuySol, estimatedTokens,
 *       feeLamports, feeSol, holderDiscount }
 *
 * The SolBorn fee is decided here (0.05 SOL, half for $SBORN holders) and
 * added as the last instruction, so the client cannot change it and a failed
 * deploy takes no fee. While BETA_FREE_LAUNCHES is on there is no fee
 * instruction at all and no treasury is needed.
 *
 * The transaction goes out unsigned: the wallet signs first (Phantom warns
 * otherwise), then /api/pump/cosign adds the mint's signature. The mint
 * keypair is generated here and kept in Redis for 3 minutes for that one
 * signature. cosign refuses a transaction that no longer does what was built
 * here, fee included. Before handing it out we simulate it, so a launch that
 * would fail is caught before the wallet asks.
 *
 * Only the slug's owner may call it, with a wallet signature (`auth`, the
 * same 'sync' signature the modal uses to republish), and one call per slug runs at a time
 * (subdomain:deploy-lock:<slug>, shared with sync). A call that outlives the
 * lock window returns no transaction. The mint, owner and lastValidBlockHeight
 * are recorded under subdomain:pending-mint:<slug> for 7 days. On the next
 * call: if that mint exists on-chain as a token mint the route records it on
 * the mirror and answers 409 { error: 'already-deployed', mint, recorded };
 * if it could still land it answers 409 { error: 'deploy-pending', retryInMs }.
 * It can't land while its mint key is unused, so a launch declined in the
 * wallet can be tried again at once: its key is destroyed first.
 * Either way no second launch is built.
 */
import { NextRequest, NextResponse } from 'next/server'
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import {
  acquireDeployLock,
  getRedis,
  DEPLOY_LOCK_TTL_SECONDS,
  getPendingDeploy,
  getProductMirror,
  getSubdomainOwner,
  isRedisConfigured,
  launchStore,
  releaseDeployLock,
  setPendingDeployLocked,
  setProductMirrorLocked,
  validateSubdomain,
  type ProductMirror,
} from '@/lib/redis'
import { buildLaunchTransaction } from '@/lib/pump/build-launch'
import { simulationError } from '@/lib/pump/cosign'
import { countStep } from '@/lib/funnel'
import { accountOwner, serverConnection } from '@/lib/pump/server-rpc'
import { decidePrepare, LOCK_RETRY_MS, type PrepareDecision } from '@/lib/pump/pending-deploy'
import { pumpFunCoinUrl } from '@/lib/mint-address'
import { BETA_FREE_LAUNCHES, chargedFeeLamports, getTreasury } from '@/lib/launch-fee'
import { getSbornBalance } from '@/lib/sborn-balance'
import { isSbornHolder } from '@/lib/sborn'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { prepareAuthError } from '@/lib/pump/prepare-auth'
import type { SubdomainAuth } from '@/lib/subdomain-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 20

interface Body {
  subdomain: string
  userPubkey: string
  /** SOL amount for the initial dev-buy in the same tx. 0 = create-only. */
  devBuySol?: number
  /** The wallet's 'sync' signature for this slug (see prepare-auth.ts). */
  auth?: SubdomainAuth
}

// Hard cap so a fat-fingered "500" cannot drain a wallet.
const MAX_DEV_BUY_SOL = 5
// Each call holds the slug's deploy for up to ~90 s, so cap calls per visitor too.
const PREPARES_PER_HOUR = 30
const HOUR_MS = 60 * 60 * 1000

function bad(error: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status })
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : e)

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-not-configured', 503)
  const treasury = getTreasury()
  if (!treasury && !BETA_FREE_LAUNCHES) return bad('treasury-not-configured', 503)

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return bad('invalid-json')
  }

  const { userPubkey } = body
  const subdomain = typeof body.subdomain === 'string' ? body.subdomain.trim().toLowerCase() : ''
  if (!subdomain || !userPubkey) return bad('missing-fields')
  const validationError = validateSubdomain(subdomain)
  if (validationError) return bad(validationError)

  const devBuySol = typeof body.devBuySol === 'number' && body.devBuySol > 0 ? body.devBuySol : 0
  if (devBuySol > MAX_DEV_BUY_SOL) return bad('dev-buy-too-large')

  let user: PublicKey
  try {
    user = new PublicKey(userPubkey)
  } catch {
    return bad('invalid-pubkey')
  }

  // Without this, anyone who knows the owner's (public) address could keep
  // the owner's deploy blocked.
  const authError = prepareAuthError(subdomain, user.toBase58(), body.auth)
  if (authError) return bad(authError, 401)

  try {
    const hits = await hitRateLimit(getRedis(), `pump-prepare:${visitorKey(clientIp(req))}`, PREPARES_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429, { retryInMs: hits.retryInMs })
  } catch (e) {
    console.error('[pump] rate limit failed', errMsg(e))
    return bad('redis-error', 502)
  }

  // One prepare per slug at a time, so two concurrent calls cannot both pass
  // the pending check and hand out two launches.
  let lock: string | null
  try {
    lock = await acquireDeployLock(subdomain)
  } catch (e) {
    console.error('[pump] lock failed', errMsg(e))
    return bad('redis-error', 502)
  }
  if (!lock) return bad('deploy-pending', 409, { retryInMs: LOCK_RETRY_MS })
  const lockedAt = Date.now()

  try {
    return await prepareLocked(subdomain, user, devBuySol, treasury, lock, lockedAt)
  } finally {
    await releaseDeployLock(subdomain, lock).catch((e) =>
      console.warn('[pump] lock release failed', errMsg(e)),
    )
  }
}

async function prepareLocked(
  subdomain: string,
  user: PublicKey,
  devBuySol: number,
  treasury: PublicKey | null,
  lock: string,
  lockedAt: number,
): Promise<NextResponse> {
  let owner: string | null
  let mirror: ProductMirror | null
  try {
    owner = await getSubdomainOwner(subdomain)
    mirror = owner === user.toBase58() ? await getProductMirror(subdomain) : null
  } catch (e) {
    console.error('[pump] redis read failed', errMsg(e))
    return bad('redis-error', 502)
  }
  if (owner && owner === user.toBase58() && !mirror?.project) return bad('mirror-not-found', 404)

  const connection = serverConnection()

  let decision: PrepareDecision
  try {
    decision = await decidePrepare(
      { user: user.toBase58(), owner, storedMint: mirror?.project?.memecoinBrief?.contractAddress },
      {
        pending: () => getPendingDeploy(subdomain),
        accountOwner: (address) => accountOwner(connection, address),
        blockHeight: () => connection.getBlockHeight('confirmed'),
      },
    )
  } catch (e) {
    // Cannot tell whether the last deploy landed: do not risk a second one.
    console.error('[pump] pending deploy check failed', errMsg(e))
    return bad('rpc-error', 502)
  }

  switch (decision.kind) {
    case 'not-owner':
      return bad('not-owner', 403)
    case 'already-deployed':
      // The address is on the stored mirror, so the page already shows it.
      return bad('already-deployed', 409, decision.mint ? { mint: decision.mint, recorded: true } : undefined)
    case 'pending': {
      let unused = false
      try {
        const pending = await getPendingDeploy(subdomain)
        unused = pending !== null && (await launchStore.takeKey(subdomain))?.mint === pending.mint
      } catch (e) {
        console.error('[pump] unused key check failed', errMsg(e))
      }
      if (!unused) return bad('deploy-pending', 409, { retryInMs: decision.retryInMs })
      break
    }
    case 'landed':
      return bad('already-deployed', 409, {
        mint: decision.mint,
        recorded: await recordLandedMint(subdomain, decision.mint, lock),
      })
    case 'build':
      break
  }

  const project = mirror!.project
  const rawTicker = project.memecoinBrief?.ticker
  const ticker = typeof rawTicker === 'string' ? rawTicker.toUpperCase() : ''
  if (!ticker) return bad('ticker-missing')
  if (typeof project.name !== 'string' || !project.name) return bad('name-missing')

  const name = project.name.slice(0, 32)
  const symbol = ticker.slice(0, 10)
  const uri = `https://solborn.xyz/api/pump/metadata/${subdomain}`

  // getSbornBalance returns 0 on RPC errors, so a failed lookup charges the
  // full fee rather than blocking the deploy. Free beta launches skip the lookup.
  const holderDiscount = BETA_FREE_LAUNCHES ? false : isSbornHolder(await getSbornBalance(user.toBase58()))
  const feeLamports = chargedFeeLamports(holderDiscount)

  const mintKeypair = Keypair.generate()
  const mint = mintKeypair.publicKey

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
      fee: feeLamports > 0 && treasury ? { treasury, lamports: feeLamports } : null,
    })
  } catch (e) {
    console.error('[pump] build failed', e)
    return bad('sdk-failed', 502)
  }

  // A launch that would fail on-chain also makes wallets warn. An RPC hiccup here blocks nothing.
  try {
    const { value } = await connection.simulateTransaction(built.tx, { sigVerify: false, commitment: 'confirmed' })
    if (value.err) {
      console.warn('[pump] simulation failed', JSON.stringify(value.err), value.logs?.slice(-4))
      return bad(simulationError(value.err, value.logs), 422)
    }
  } catch (e) {
    console.warn('[pump] simulation unavailable', errMsg(e))
  }
  const txBase64 = Buffer.from(built.tx.serialize()).toString('base64')

  // Early exit: if this call ran so long that the lock may have expired,
  // another prepare could be running too. Hand out nothing.
  if (Date.now() - lockedAt > DEPLOY_LOCK_TTL_SECONDS * 1000 - 5_000) {
    console.error('[pump] prepare ran past the lock window, dropping the transaction')
    return bad('lock-lost', 502)
  }

  // Record the mint before the client can sign, so a landed deploy is
  // recognised by the next prepare-create and by the post-deploy sync, and a
  // deploy that may still land blocks a second one until its blockhash expires.
  // The write only happens while the lock is still ours; if it was lost, the
  // transaction is dropped. The key goes in last: without the pending record
  // there is nothing cosign could sign.
  let written: boolean
  try {
    written =
      (await setPendingDeployLocked(subdomain, lock, {
        mint: mint.toBase58(),
        lastValidBlockHeight: built.lastValidBlockHeight,
        owner: user.toBase58(),
      })) &&
      (await launchStore.setKeyLocked(subdomain, lock, {
        mint: mint.toBase58(),
        owner: user.toBase58(),
        secret: Buffer.from(mintKeypair.secretKey).toString('base64'),
        tx: txBase64,
      }))
  } catch (e) {
    console.error('[pump] recording pending mint failed', errMsg(e))
    return bad('redis-error', 502)
  }
  if (!written) {
    console.error('[pump] deploy lock lost before recording, dropping the transaction')
    return bad('lock-lost', 502)
  }

  await countStep('sign')
  return NextResponse.json({
    txBase64,
    mintPubkey: mint.toBase58(),
    name,
    symbol,
    uri,
    blockhash: built.blockhash,
    lastValidBlockHeight: built.lastValidBlockHeight,
    devBuySol,
    estimatedTokens: built.estimatedTokens,
    feeLamports,
    feeSol: feeLamports / LAMPORTS_PER_SOL,
    holderDiscount,
  })
}

/**
 * Write a landed mint onto the mirror. Re-reads the mirror first so an edit
 * synced since the decision is kept, and never replaces an address that is
 * already there. Returns whether the mirror now shows this mint.
 */
async function recordLandedMint(subdomain: string, mint: string, lock: string): Promise<boolean> {
  try {
    const fresh = await getProductMirror(subdomain)
    if (!fresh?.project) return false
    const brief = fresh.project.memecoinBrief
    if (brief?.contractAddress) return brief.contractAddress === mint
    return await setProductMirrorLocked(subdomain, lock, {
      ...fresh,
      project: {
        ...fresh.project,
        memecoinBrief: {
          ...(brief ?? { ticker: '', vibe: '', targetCommunity: '', lore: '', edge: '' }),
          contractAddress: mint,
          pumpFunUrl: pumpFunCoinUrl(mint) ?? undefined,
        },
      },
    })
  } catch (e) {
    console.error('[pump] recording landed mint failed', errMsg(e))
    return false
  }
}
