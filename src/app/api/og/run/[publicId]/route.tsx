/**
 * Share card for a run of the day: how far the pet got on today's chart, drawn
 * on the chart itself, 1200x630.
 */
import { ImageResponse } from 'next/og'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { petSvg } from '@/lib/pet/sprite'
import { isPublicId } from '@/lib/race'
import { isRedisConfigured } from '@/lib/redis'
import { dailyChart, dailyRunOf } from '@/lib/run/daily-server'
import { BLOCK_W } from '@/lib/run/level'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface RouteProps {
  params: Promise<{ publicId: string }>
}

const W = 1200
/** Screen pixels per scene pixel of height. */
const TALL = 2.1
const PET = 144

export async function GET(_req: Request, { params }: RouteProps) {
  const { publicId } = await params
  const day = Math.floor(Date.now() / 86_400_000)
  const run = isPublicId(publicId) && isRedisConfigured() ? await dailyRunOf(day, publicId).catch(() => null) : null
  const [chart, fonts] = await Promise.all([isRedisConfigured() ? dailyChart(day).catch(() => null) : null, ogFonts()])
  const level = chart?.level ?? []
  const wide = level.length ? W / level.length : 0
  // The chart starts over after its last candle.
  const reached = run && level.length ? Math.floor(run.x / BLOCK_W) : -1
  const at = level.length ? reached % level.length : -1
  // A run that ended in a hole stands on the edge of it.
  let edge = at
  while (edge > 0 && level[edge]?.gap) edge--

  const pet = run
    ? `data:image/svg+xml;base64,${Buffer.from(petSvg({ stage: run.stage, mood: 'happy', variant: run.variant, frame: 0 }, 6)).toString('base64')}`
    : null

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#ffffff', color: '#0a0a0a', fontFamily: OG_FONT_FAMILY }}>
        <div style={{ position: 'absolute', left: 64, right: 64, top: 48, display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 800 }}>
          <span>solborn.xyz/run</span>
          {run && <span>{`#${run.rank} of ${run.runners} so far`}</span>}
        </div>
        <div style={{ position: 'absolute', left: 58, top: 104, display: 'flex', fontSize: 132, fontWeight: 900, lineHeight: 0.95, letterSpacing: -6 }}>
          {run ? `${run.candles} ${run.candles === 1 ? 'CANDLE' : 'CANDLES'}` : 'RUN THE CHART'}
        </div>
        <div style={{ position: 'absolute', left: 64, top: 244, display: 'flex', fontSize: 34, fontWeight: 700, color: '#3a3a3a' }}>
          {run && chart ? `${run.name} on today’s $${chart.ticker} chart. Go further.` : 'One chart a day, the same for everyone.'}
        </div>
        {level.map((b, i) =>
          b.gap ? null : (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: i * wide,
                bottom: 0,
                width: Math.max(2, wide - 3),
                height: b.h * TALL,
                background: i <= at || reached >= level.length ? '#6b2fd9' : '#dcdcdc',
              }}
            />
          ),
        )}
        {pet && edge >= 0 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pet}
            alt=""
            width={PET}
            height={PET}
            // The feet are two rows above the picture's bottom edge.
            style={{ position: 'absolute', left: Math.min(W - PET, Math.max(0, (edge + 0.5) * wide - PET / 2)), bottom: level[edge].h * TALL - 12 }}
          />
        )}
      </div>
    ),
    { width: W, height: 630, fonts },
  )
}
