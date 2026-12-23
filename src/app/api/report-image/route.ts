/**
 * /api/report-image — a visitor flags a coin picture.
 *
 *   POST { imageId, slug }  → { ok: true }
 *   errors: { error: 'report-invalid' | 'report-unavailable' | 'rate-limited' }
 *
 * Reports go to the Redis list image:reports (newest first, last 1000 kept)
 * for a person to read. Nothing is hidden automatically. To take a picture
 * down: npx wrangler kv key delete --binding COIN_IMAGES "img:<id>" --remote
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured, validateSubdomain } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { isImageId } from '@/lib/coin-image'
import { isHouseSlug } from '@/lib/house-coin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { imageId?: unknown; slug?: unknown } | null
  const imageId = body?.imageId
  const slug = typeof body?.slug === 'string' ? body.slug : ''
  if (!isImageId(imageId) || (!isHouseSlug(slug) && validateSubdomain(slug) !== null))
    return NextResponse.json({ error: 'report-invalid' }, { status: 400 })
  if (!isRedisConfigured()) return NextResponse.json({ error: 'report-unavailable' }, { status: 503 })
  try {
    const redis = getRedis()
    const hits = await hitRateLimit(redis, `image-report:${visitorKey(clientIp(req))}`, 10, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'rate-limited' }, { status: 429 })
    await redis.lpush('image:reports', JSON.stringify({ imageId, slug, at: Date.now() }))
    await redis.ltrim('image:reports', 0, 999)
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[report-image] failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'report-unavailable' }, { status: 503 })
  }
}
