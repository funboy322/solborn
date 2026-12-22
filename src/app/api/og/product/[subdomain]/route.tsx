/**
 * Per-coin 1200x630 share card, rendered from the Redis mirror so every
 * `<slug>.solborn.xyz` unfurls with its own ticker on X / Telegram / Discord.
 * Cached for an hour: the text only changes on Republish.
 */
import { ImageResponse } from 'next/og'
import { getProductMirror, isRedisConfigured } from '@/lib/redis'
import { isMintAddress } from '@/lib/mint-address'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'

export const runtime = 'nodejs'
export const revalidate = 3600

interface RouteProps {
  params: Promise<{ subdomain: string }>
}

const SIZE = { width: 1200, height: 630 }

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

/** Long tickers get a smaller size so they stay on one line. */
function tickerSize(text: string): number {
  if (text.length <= 6) return 200
  if (text.length <= 8) return 160
  return 124
}

function fallback() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#ffffff',
          color: '#0a0a0a',
          fontSize: 64,
          fontWeight: 900,
          fontFamily: OG_FONT_FAMILY,
        }}
      >
        SOLBORN
      </div>
    ),
    SIZE,
  )
}

export async function GET(_req: Request, { params }: RouteProps) {
  const { subdomain } = await params
  if (!isRedisConfigured()) return fallback()
  const mirror = await getProductMirror(subdomain).catch(() => null)
  const project = mirror?.project
  if (!project) return fallback()

  const brief = project.memecoinBrief
  const name = (str(project.name) ?? subdomain).slice(0, 40)
  const ticker = `$${(str(brief?.ticker) ?? name).toUpperCase().slice(0, 10)}`
  const tagline = (str(project.tagline) ?? str(project.description) ?? '').slice(0, 120)
  const live = isMintAddress(brief?.contractAddress)
  const fonts = await ogFonts(
    `${subdomain}.solborn.xyz (${name}) ${ticker} ${tagline} Live on pump.fun Not launched yet`,
  )

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 72px',
          background: '#ffffff',
          color: '#0a0a0a',
          fontFamily: OG_FONT_FAMILY,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28 }}>
          <span style={{ fontWeight: 800 }}>{subdomain}.solborn.xyz</span>
          <span style={{ color: '#555555' }}>({name})</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              fontSize: tickerSize(ticker),
              fontWeight: 900,
              lineHeight: 0.9,
              letterSpacing: -6,
            }}
          >
            {ticker}
          </div>
          {tagline && (
            <div style={{ display: 'flex', marginTop: 24, fontSize: 36, fontWeight: 600, color: '#3a3a3a' }}>
              {tagline}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 28, fontWeight: 700 }}>
          <div style={{ display: 'flex', width: 96, height: 12, background: '#1f4bff' }} />
          <span>{live ? 'Live on pump.fun' : 'Not launched yet'}</span>
        </div>
      </div>
    ),
    { ...SIZE, fonts },
  )
}
