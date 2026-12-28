/**
 * /api/kit/image — draws a picture for a coin.
 *
 *   POST { brief, idea? }  → { imageId }
 *   errors: { error: 'invalid-json' | 'brief-invalid' | 'image-unavailable'
 *             | 'rate-limit-unavailable' | 'rate-limited' | 'image-daily-cap'
 *             | 'image-refused' | 'image-failed' }
 *
 * Free, no wallet needed. 6 pictures per IP per hour (an IPv6 address counts
 * by its /64, which one person usually holds whole) and a daily cap for the
 * whole site, both in Redis, so the free Workers AI allowance can't be drained.
 * Llama Guard checks every prompt before anything is drawn.
 *
 * Taking a picture down: npx wrangler kv key delete --binding COIN_IMAGES "img:<id>" --remote
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { normaliseKitBrief } from '@/lib/ai/kit-prompt'
import { IMAGE_LIMIT_PER_HOUR, coinImagePrompt, dailyAllowanceRetry, newImageId } from '@/lib/coin-image'
import { drawCoinImage, imageBackend, promptIsSafe, saveCoinImage } from '@/lib/coin-image-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SITE_PER_DAY = 400
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status })
}

export async function POST(req: NextRequest) {
  let body: { brief?: unknown; idea?: unknown }
  try {
    body = (await req.json()) as { brief?: unknown; idea?: unknown }
  } catch {
    return bad('invalid-json')
  }
  const brief = normaliseKitBrief(body.brief)
  if (!brief) return bad('brief-invalid')

  const backend = await imageBackend()
  if (!backend) return bad('image-unavailable', 503)

  if (!isRedisConfigured()) return bad('rate-limit-unavailable', 503)
  try {
    const redis = getRedis()
    const mine = await hitRateLimit(redis, `image:${visitorKey(clientIp(req))}`, IMAGE_LIMIT_PER_HOUR, HOUR_MS)
    if (!mine.ok) return bad('rate-limited', 429, { retryInMs: mine.retryInMs })
    const site = await hitRateLimit(redis, 'image:site', SITE_PER_DAY, DAY_MS)
    if (!site.ok) return bad('image-daily-cap', 429, { retryInMs: site.retryInMs })
  } catch (e) {
    console.error('[kit/image] rate limit failed:', e)
    return bad('rate-limit-unavailable', 503)
  }

  const prompt = coinImagePrompt({ ...brief, idea: typeof body.idea === 'string' ? body.idea : undefined })
  try {
    if (!(await promptIsSafe(backend, prompt))) return bad('image-refused', 422)
  } catch (e) {
    console.error('[kit/image] guard failed:', e instanceof Error ? e.message : e)
    const retryInMs = dailyAllowanceRetry(e)
    if (retryInMs !== null) return bad('image-daily-cap', 429, { retryInMs })
    return bad('image-failed', 502)
  }

  const id = newImageId()
  try {
    const bytes = await drawCoinImage(backend, prompt)
    await saveCoinImage(backend, id, bytes)
  } catch (e) {
    console.error('[kit/image] draw failed:', e instanceof Error ? e.message : e)
    const retryInMs = dailyAllowanceRetry(e)
    if (retryInMs !== null) return bad('image-daily-cap', 429, { retryInMs })
    return bad('image-failed', 502)
  }
  return NextResponse.json({ imageId: id })
}
