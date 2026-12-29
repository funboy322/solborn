/**
 * /api/run?slug=<slug> — a coin's chart as a level for the chart run.
 *
 *   GET → { slug, ticker, stage, variant, beta, level, real, hours }
 *   errors: 'run-unavailable' | 'bad-request' | 'unknown-coin'
 *
 * `real` is false when the coin has too few trades and the hills are made up.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isRedisConfigured } from '@/lib/redis'
import { chartFor } from '@/lib/run/chart-server'
import { villageSnapshot } from '@/lib/village/snapshot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function GET(req: NextRequest) {
  if (!isRedisConfigured()) return err('run-unavailable', 503)
  const slug = req.nextUrl.searchParams.get('slug') ?? ''
  if (!slug || slug.length > 64) return err('bad-request', 400)
  try {
    const coin = (await villageSnapshot()).coins.find((c) => c.slug === slug)
    if (!coin) return err('unknown-coin', 404)
    const chart = await chartFor(slug)
    return NextResponse.json({ slug, ticker: coin.ticker, stage: coin.stage, variant: coin.variant, beta: coin.beta, ...chart })
  } catch (e) {
    console.error('[run] failed', e instanceof Error ? e.message : e)
    return err('run-unavailable', 503)
  }
}
