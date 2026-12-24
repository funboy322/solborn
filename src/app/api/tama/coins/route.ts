/**
 * /api/tama/coins — pets of the coins a wallet launched, as that creator's
 * tamagotchis.
 *
 *   GET                                            → { wallet | null, coins: [...] }
 *   POST { action: 'signin', wallet, issuedAt, signature }  → { wallet }
 *   POST { action: 'signout' }                     → { wallet: null }
 *   POST { slug, action: 'feed'|'sleep'|'wake'|'game', score? } → { coin, snacks, gameSnacksLeft, earned }
 *   errors: 'tama-unavailable' | 'bad-request' | 'auth-expired' | 'auth-invalid' | 'signed-out'
 *           | 'not-yours' | 'not-launched' | 'rate-limited' | the tamagotchi's own errors
 *
 * A session is a random token in an httpOnly cookie, mapped to the wallet in
 * Redis for 30 days. Snacks come from the player's own pet (race cookie).
 */

import { NextRequest, NextResponse } from 'next/server'
import {
  getProductMirrorsBatch,
  getRedis,
  getSubdomainOwner,
  getSubdomainOwnersBatch,
  getWalletSlugs,
  isRedisConfigured,
} from '@/lib/redis'
import { hitRateLimit } from '@/lib/rate-limit'
import { isMintAddress } from '@/lib/mint-address'
import { verifyWalletMessage } from '@/lib/subdomain-auth-server'
import { buildPetSignInMessage, WALLET_SIGNIN_TTL_MS } from '@/lib/pet/wallet-signin'
import { getCoinStatsBatch } from '@/lib/pump/coin-stats-server'
import { petStage, petVariant, stageLabel } from '@/lib/pet/state'
import { betaNumber } from '@/lib/pet/beta'
import { hearts, isAsleep, tamaMood, tamaMoodText, type TamaAction } from '@/lib/pet/tama'
import { coinTamaAction, peekCoinTamas, type CoinTamaState } from '@/lib/pet/tama-store'
import { publicIdOf } from '@/lib/race-store'
import { playerSecret, setPlayerCookie } from '@/lib/race-cookie'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const COOKIE = 'sb_pet_wallet'
const SESSION_TTL = 30 * 24 * 60 * 60
const MAX_COINS = 20
const sessionKey = (token: string) => `petwallet:${token}`
const ACTIONS: TamaAction[] = ['feed', 'sleep', 'wake', 'game']

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

async function sessionWallet(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(COOKIE)?.value
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null
  return (await getRedis().get<string>(sessionKey(token))) ?? null
}

interface CoinBase {
  slug: string
  name: string
  ticker: string
  stage: ReturnType<typeof petStage>
  stageText: string
  variant: number
  beta: boolean
  launched: boolean
}

function coinView(base: CoinBase, t: CoinTamaState, now: number) {
  const n = t.needs
  return {
    ...base,
    mood: base.launched ? tamaMood(n, now) : ('calm' as const),
    moodText: base.launched ? tamaMoodText(n, now) : 'Still an egg. It hatches when the coin launches.',
    hearts: { food: hearts(n.food), joy: hearts(n.joy), energy: hearts(n.energy) },
    asleep: isAsleep(n, now),
    sleepUntil: n.sleepUntil,
    careDays: t.careDays,
  }
}

/** The coins this wallet launched here, with what their pets look like. */
async function coinBases(wallet: string, only?: string): Promise<CoinBase[]> {
  const all = (await getWalletSlugs(wallet)).sort()
  const slugs = (only ? all.filter((s) => s === only) : all).slice(0, MAX_COINS)
  const [owners, mirrors] = await Promise.all([getSubdomainOwnersBatch(slugs), getProductMirrorsBatch(slugs)])
  const mine = slugs
    .map((slug, i) => ({ slug, mirror: mirrors[i] }))
    .filter((c, i) => owners[i] === wallet && c.mirror?.project)
  const mintOf = (c: (typeof mine)[number]) => {
    const ca = c.mirror?.project.memecoinBrief?.contractAddress
    return typeof ca === 'string' && isMintAddress(ca.trim()) ? ca.trim() : null
  }
  const stats = await getCoinStatsBatch(mine.map(mintOf).filter((m): m is string => Boolean(m)))
  return Promise.all(
    mine.map(async (c) => {
      const mint = mintOf(c)
      const s = mint ? stats[mint] ?? null : null
      const stage = petStage(Boolean(mint), s)
      const p = c.mirror!.project
      const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : c.slug
      const tk = typeof p.memecoinBrief?.ticker === 'string' && p.memecoinBrief.ticker.trim() ? p.memecoinBrief.ticker : name
      return {
        slug: c.slug,
        name,
        ticker: tk.replace(/^\$/, '').toUpperCase(),
        stage,
        stageText: stageLabel(stage, s),
        variant: petVariant(c.slug),
        beta: mint ? Boolean(await betaNumber(c.slug).catch(() => null)) : false,
        launched: Boolean(mint),
      }
    }),
  )
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('tama-unavailable', 503)
  try {
    const wallet = await sessionWallet(req)
    if (!wallet) return NextResponse.json({ wallet: null, coins: [] })
    const now = Date.now()
    const bases = await coinBases(wallet)
    const tamas = await peekCoinTamas(bases.map((b) => b.slug), now)
    return NextResponse.json({ wallet, coins: bases.map((b, i) => coinView(b, tamas[i], now)) })
  } catch (e) {
    console.error('[tama/coins] list failed', e instanceof Error ? e.message : e)
    return err('tama-unavailable', 503)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('tama-unavailable', 503)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return err('bad-request')
  const redis = getRedis()

  try {
    if (body.action === 'challenge') return NextResponse.json({ issuedAt: Date.now() })

    if (body.action === 'signin') {
      const { wallet, issuedAt, signature } = body
      if (typeof wallet !== 'string' || typeof issuedAt !== 'number' || typeof signature !== 'string') return err('bad-request')
      const age = Date.now() - issuedAt
      if (age > WALLET_SIGNIN_TTL_MS || age < -60_000) {
        console.warn('[tama/coins] signin expired', { wallet, age })
        return err('auth-expired', 401)
      }
      if (!verifyWalletMessage(wallet, buildPetSignInMessage(wallet, issuedAt), signature)) {
        console.warn('[tama/coins] signin bad signature', { wallet, sigLength: signature.length })
        return err('auth-invalid', 401)
      }
      // Each signature signs in once.
      const fresh = await redis.set(`petwallet:sig:${signature.slice(0, 88)}`, 1, { nx: true, ex: 600 })
      if (fresh !== 'OK') return err('auth-expired', 401)
      const bytes = crypto.getRandomValues(new Uint8Array(32))
      const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      await redis.set(sessionKey(token), wallet, { ex: SESSION_TTL })
      const res = NextResponse.json({ wallet })
      res.cookies.set(COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_TTL,
      })
      return res
    }

    if (body.action === 'signout') {
      const token = req.cookies.get(COOKIE)?.value
      if (token && /^[0-9a-f]{64}$/.test(token)) await redis.del(sessionKey(token))
      const res = NextResponse.json({ wallet: null })
      res.cookies.delete(COOKIE)
      return res
    }

    const action = ACTIONS.find((a) => a === body.action)
    const slug = typeof body.slug === 'string' ? body.slug : ''
    if (!action || !slug) return err('bad-request')
    const wallet = await sessionWallet(req)
    if (!wallet) return err('signed-out', 401)
    if ((await getSubdomainOwner(slug)) !== wallet) return err('not-yours', 403)
    const [base] = await coinBases(wallet, slug)
    if (!base) return err('not-yours', 403)
    if (!base.launched) return err('not-launched', 409)

    const { secret, fresh } = playerSecret(req)
    const player = await publicIdOf(secret)
    const hits = await hitRateLimit(redis, `tama:act:${player}`, 120, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    const now = Date.now()
    const r = await coinTamaAction(slug, player, action, typeof body.score === 'number' ? body.score : undefined, now)
    const res = r.ok
      ? NextResponse.json({
          coin: coinView(base, r.coin, now),
          snacks: r.player.snacks,
          gameSnacksLeft: r.player.gameSnacksLeft,
          earned: r.earned,
        })
      : NextResponse.json({ error: r.error }, { status: 409 })
    if (fresh) setPlayerCookie(res, secret)
    return res
  } catch (e) {
    console.error('[tama/coins] action failed', e instanceof Error ? e.message : e)
    return err('tama-unavailable', 503)
  }
}
