/**
 * /api/run/daily — the run of the day: one chart for everyone, its board and
 * the runs to race against, for the player in the race cookie.
 *
 *   GET ?vs=<publicId>       → DailyView; `vs` is who sent a challenge link
 *   POST { day, log, rules } a finished run as its button presses, and the RULES it was played by
 *     → { id, score, record, board, bear? }   `bear` is what the run did to the weekly bear
 *   errors: 'run-unavailable' | 'no-chart' | 'bad-request' | 'no-pet'
 *     | 'day-over' | 'old-rules' | 'too-many-pets' | 'busy' | 'rate-limited'
 *
 * The score is worked out here from the presses; the browser never sends one.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dayOf } from '@/lib/pet/state'
import { isPlayerSecret, isPublicId } from '@/lib/race'
import { RACE_COOKIE } from '@/lib/race-cookie'
import { publicIdOf } from '@/lib/race-store'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { dayEnds, type DailyView } from '@/lib/run/daily'
import { dailyBoard, dailyChart, dailyWinner, saveRun } from '@/lib/run/daily-server'
import { RULES, isLog } from '@/lib/run/replay'
import { bearBrief } from '@/lib/village/bear-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** A run begun before midnight still counts for this long after it. */
const GRACE_MS = 5 * 60 * 1000
const RUNS_PER_HOUR = 240
const MAX_BODY = 60_000

const err = (error: string, status: number) => NextResponse.json({ error }, { status })

async function playerOf(req: NextRequest): Promise<string | null> {
  const secret = req.cookies.get(RACE_COOKIE)?.value
  return isPlayerSecret(secret) ? publicIdOf(secret) : null
}

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('run-unavailable', 503)
  const vs = req.nextUrl.searchParams.get('vs')
  const rivalId = isPublicId(vs) ? vs : null
  try {
    const day = dayOf(Date.now())
    const [id, chart] = await Promise.all([playerOf(req), dailyChart(day)])
    if (!chart) return err('no-chart', 503)
    const [{ rival, ...board }, yesterday, bear] = await Promise.all([
      dailyBoard(day, id, rivalId),
      dailyWinner(day - 1).catch(() => null),
      bearBrief().catch(() => null),
    ])
    const view: DailyView = {
      ...chart,
      ...board,
      id,
      yesterday,
      bear,
      ...(rivalId && rivalId !== id ? { rival: rival && { name: rival.name, candles: rival.candles } } : {}),
    }
    return NextResponse.json(view)
  } catch (e) {
    console.error('[run/daily] read failed', e instanceof Error ? e.message : e)
    return err('run-unavailable', 503)
  }
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('run-unavailable', 503)
  const id = await playerOf(req)
  if (!id) return err('no-pet', 401)
  const text = await req.text().catch(() => '')
  if (text.length > MAX_BODY) return err('bad-request', 413)
  let body: { day?: unknown; log?: unknown; rules?: unknown } | null = null
  try {
    body = JSON.parse(text)
  } catch {}
  if (!body || typeof body.day !== 'number' || !isLog(body.log)) return err('bad-request', 400)

  if (body.rules !== RULES) return err('old-rules', 409)

  const now = Date.now()
  const today = dayOf(now)
  if (body.day !== today && !(body.day === today - 1 && now < dayEnds(body.day) + GRACE_MS)) return err('day-over', 409)
  try {
    const visitor = visitorKey(clientIp(req))
    const hits = await hitRateLimit(getRedis(), `run:day:act:${visitor}`, RUNS_PER_HOUR, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited', retryInMs: hits.retryInMs }, { status: 429 })
    // One run at a time per player, so two at once can't take the same candles off the bear twice.
    const redis = getRedis()
    const lock = `run:day:busy:${id}`
    if ((await redis.set(lock, 1, { nx: true, px: 8000 })) !== 'OK') return err('busy', 503)
    try {
      const r = await saveRun(body.day, id, visitor, body.log, now)
      if (!r.ok) return err(r.error, r.error === 'no-chart' ? 503 : r.error === 'no-pet' ? 401 : 409)
      return NextResponse.json({ id, score: r.score, record: r.record, board: await dailyBoard(body.day, id), ...(r.bear ? { bear: r.bear } : {}) })
    } finally {
      await redis.del(lock)
    }
  } catch (e) {
    console.error('[run/daily] save failed', e instanceof Error ? e.message : e)
    return err('run-unavailable', 503)
  }
}
