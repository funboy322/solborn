/**
 * /api/check/opinions — what a coin's holders say about it.
 *
 *   GET  ?mint=<address> → { opinions: Opinion[] }
 *   POST { mint, wallet, text, issuedAt, signature } → { opinions }
 *        text null takes the wallet's earlier opinion back
 *   errors: { ok: false, error }
 *
 * The wallet signs its words and must hold the coin when they arrive. The
 * creator wallet has its own notes and can't pose as a holder.
 */

import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { CHECKIN_TTL_MS } from '@/lib/check'
import { CheckError, checkCoin } from '@/lib/check-server'
import { isMintAddress } from '@/lib/mint-address'
import { OPINION_MIN_PCT, cleanOpinion, opinionMessage } from '@/lib/opinions'
import { isMuted, readHolding, readOpinions, removeOpinion, saveOpinion } from '@/lib/opinions-server'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { verifyWalletMessage } from '@/lib/subdomain-auth-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const READS_PER_HOUR = 120
const WRITES_PER_HOUR = 20
const CHANGES_PER_DAY = 5
const HOUR_MS = 3_600_000

const STATUS: Record<string, number> = { 'not-pump': 404, 'coin-nameless': 404, 'rpc-error': 502, 'check-full': 503 }

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status })
}

function failed(e: unknown) {
  if (e instanceof CheckError) return bad(e.code, STATUS[e.code])
  console.error('[opinions] failed', e instanceof Error ? e.message : e)
  return bad('redis-error', 502)
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)
  const mint = req.nextUrl.searchParams.get('mint')?.trim() ?? ''
  if (!isMintAddress(mint)) return bad('mint-invalid')
  try {
    const hits = await hitRateLimit(getRedis(), `opinions:${visitorKey(clientIp(req))}`, READS_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
    return NextResponse.json({ opinions: await readOpinions(mint) })
  } catch (e) {
    return failed(e)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') return bad('invalid-json')
  const { mint, wallet, issuedAt, signature } = body
  if (typeof mint !== 'string' || !isMintAddress(mint)) return bad('mint-invalid')
  if (typeof wallet !== 'string' || !isMintAddress(wallet)) return bad('invalid-wallet')
  if (typeof issuedAt !== 'number' || !Number.isFinite(issuedAt) || typeof signature !== 'string') return bad('auth-missing', 401)
  let text: string | null = null
  if (body.text !== null) {
    const cleaned = cleanOpinion(body.text)
    if ('error' in cleaned) return bad(cleaned.error)
    text = cleaned.note
  }

  const now = Date.now()
  if (now - issuedAt > CHECKIN_TTL_MS || issuedAt - now > 60_000) return bad('auth-expired', 401)
  if (!verifyWalletMessage(wallet, opinionMessage(mint, wallet, text, issuedAt), signature)) return bad('auth-invalid', 401)

  try {
    const redis = getRedis()
    const hits = await hitRateLimit(redis, `opinion:${visitorKey(clientIp(req))}`, WRITES_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
    const once = `check:used:${createHash('sha256').update(`opinion|${mint}|${wallet}|${issuedAt}|${text}`).digest('hex')}`

    if (text === null) {
      if ((await redis.set(once, 1, { nx: true, ex: 600 })) !== 'OK') return bad('opinion-sent', 409)
      await removeOpinion(mint, wallet)
      return NextResponse.json({ opinions: await readOpinions(mint) })
    }

    if (await isMuted(wallet)) return bad('opinion-muted', 403)
    const { dev } = await checkCoin(mint)
    if (dev === wallet) return bad('opinion-dev', 403)
    const holding = await readHolding(mint, wallet).catch((e) => {
      console.error('[opinions] holding failed', e instanceof Error ? e.message : e)
      throw new CheckError('rpc-error')
    })
    if (!holding || holding.pct < OPINION_MIN_PCT) return bad('opinion-holder', 403)
    if ((await redis.set(once, 1, { nx: true, ex: 600 })) !== 'OK') return bad('opinion-sent', 409)
    if (!(await hitRateLimit(redis, `opinion:${mint}:${wallet}`, CHANGES_PER_DAY, 24 * HOUR_MS)).ok) return bad('opinion-limit', 429)
    if (!(await saveOpinion(mint, wallet, { text, at: now, ...holding }))) return bad('opinions-full', 409)
    return NextResponse.json({ opinions: await readOpinions(mint) })
  } catch (e) {
    return failed(e)
  }
}
