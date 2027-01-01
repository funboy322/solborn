/**
 * /api/check — is the dev of a pump.fun coin still around?
 *
 *   GET  ?mint=<address>  → CheckView (public chain data and signed notes)
 *   GET                   → { recent: RecentCheckin[] }
 *   POST { mint, wallet, note, issuedAt, signature } → CheckView
 *   errors: { ok: false, error }
 *
 * Only the wallet that made the coin may check in, read from Solana here. The
 * signed text holds the coin, the note and the time, so a note can't be
 * changed, moved to another coin or sent twice.
 */

import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { CHECKIN_TTL_MS, checkinMessage, cleanNote } from '@/lib/check'
import { CheckError, checkCoin, recentCheckins, saveCheckin } from '@/lib/check-server'
import { countStep } from '@/lib/funnel'
import { isMintAddress } from '@/lib/mint-address'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { verifyWalletMessage } from '@/lib/subdomain-auth-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const LOOKS_PER_HOUR = 60
const NOTES_PER_DAY = 3
const HOUR_MS = 3_600_000

const STATUS: Record<string, number> = { 'not-pump': 404, 'coin-nameless': 404, 'rpc-error': 502, 'check-full': 503 }

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status })
}

function failed(e: unknown) {
  if (e instanceof CheckError) return bad(e.code, STATUS[e.code])
  console.error('[check] failed', e instanceof Error ? e.message : e)
  return bad('redis-error', 502)
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return bad('redis-unavailable', 503)
  const asked = req.nextUrl.searchParams.get('mint')
  try {
    if (asked === null) return NextResponse.json({ recent: await recentCheckins() })
    const mint = asked.trim()
    if (!isMintAddress(mint)) return bad('mint-invalid')
    const hits = await hitRateLimit(getRedis(), `check:${visitorKey(clientIp(req))}`, LOOKS_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
    const view = await checkCoin(mint)
    await countStep('checked')
    return NextResponse.json(view)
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
  const cleaned = cleanNote(body.note)
  if ('error' in cleaned) return bad(cleaned.error)
  const { note } = cleaned

  const now = Date.now()
  if (now - issuedAt > CHECKIN_TTL_MS || issuedAt - now > 60_000) return bad('auth-expired', 401)
  if (!verifyWalletMessage(wallet, checkinMessage(mint, wallet, note, issuedAt), signature)) return bad('auth-invalid', 401)

  try {
    const redis = getRedis()
    const hits = await hitRateLimit(redis, `check:${visitorKey(clientIp(req))}`, LOOKS_PER_HOUR, HOUR_MS)
    if (!hits.ok) return bad('too-many-tries', 429)
    const view = await checkCoin(mint)
    if (view.dev !== wallet) return bad('not-creator', 403)
    const once = `check:used:${createHash('sha256').update(`${mint}|${wallet}|${issuedAt}|${note}`).digest('hex')}`
    if ((await redis.set(once, 1, { nx: true, ex: 600 })) !== 'OK') return bad('note-sent', 409)
    if (!(await hitRateLimit(redis, `check-note:${mint}`, NOTES_PER_DAY, 24 * HOUR_MS)).ok) return bad('note-limit', 429)
    await saveCheckin({ mint, ticker: view.ticker, name: view.name, note, at: now })
    return NextResponse.json({ ...view, notes: [{ note, at: now }, ...view.notes].slice(0, 10) })
  } catch (e) {
    return failed(e)
  }
}
