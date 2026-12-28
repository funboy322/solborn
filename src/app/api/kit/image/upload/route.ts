/**
 * /api/kit/image/upload — keeps a creator's own picture for their coin.
 *
 *   POST  body: the JPEG bytes (Content-Type: image/jpeg)  → { imageId }
 *   errors: { error: 'image-too-large' | 'image-not-jpeg' | 'image-unavailable'
 *             | 'rate-limit-unavailable' | 'rate-limited' | 'image-daily-cap'
 *             | 'upload-refused' | 'image-failed' }
 *
 * The browser crops the file to a square and re-encodes it as JPEG before it
 * gets here, which also drops EXIF data such as location. Here: at most
 * MAX_BYTES, JPEG only, 10 uploads per IP per hour and a site-wide daily cap,
 * then a vision model checks the picture before it is kept. If the check
 * fails to answer, the upload is refused.
 *
 * Taking a picture down: npx wrangler kv key delete --binding COIN_IMAGES "img:<id>" --remote
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { UPLOAD_MAX_BYTES as MAX_BYTES, newImageId, dailyAllowanceRetry } from '@/lib/coin-image'
import { imageBackend, saveCoinImage, uploadIsSafe } from '@/lib/coin-image-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UPLOADS_PER_HOUR = 10
const SITE_PER_DAY = 300
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status })
}

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return bad('image-too-large', 413)
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (bytes.length > MAX_BYTES) return bad('image-too-large', 413)
  if (!isJpeg(bytes)) return bad('image-not-jpeg', 415)

  const backend = await imageBackend()
  if (!backend) return bad('image-unavailable', 503)

  if (!isRedisConfigured()) return bad('rate-limit-unavailable', 503)
  try {
    const redis = getRedis()
    const mine = await hitRateLimit(redis, `image-upload:${visitorKey(clientIp(req))}`, UPLOADS_PER_HOUR, HOUR_MS)
    if (!mine.ok) return bad('rate-limited', 429, { retryInMs: mine.retryInMs })
    const site = await hitRateLimit(redis, 'image-upload:site', SITE_PER_DAY, DAY_MS)
    if (!site.ok) return bad('image-daily-cap', 429, { retryInMs: site.retryInMs })
  } catch (e) {
    console.error('[kit/image/upload] rate limit failed:', e)
    return bad('rate-limit-unavailable', 503)
  }

  try {
    if (!(await uploadIsSafe(backend, bytes))) return bad('upload-refused', 422)
  } catch (e) {
    console.error('[kit/image/upload] check failed:', e instanceof Error ? e.message : e)
    const retryInMs = dailyAllowanceRetry(e)
    if (retryInMs !== null) return bad('image-daily-cap', 429, { retryInMs })
    return bad('image-failed', 502)
  }

  const id = newImageId()
  try {
    await saveCoinImage(backend, id, bytes, 'upload')
  } catch (e) {
    console.error('[kit/image/upload] save failed:', e instanceof Error ? e.message : e)
    return bad('image-failed', 502)
  }
  return NextResponse.json({ imageId: id })
}
