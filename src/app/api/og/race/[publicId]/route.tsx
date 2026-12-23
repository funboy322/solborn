/**
 * Share card for a race player: their made-up name and score, 1200x630.
 */
import { ImageResponse } from 'next/og'
import { isRedisConfigured } from '@/lib/redis'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { isPublicId, playerName, scoreLine } from '@/lib/race'
import { playerStats } from '@/lib/race-store'

export const runtime = 'nodejs'
export const revalidate = 600

interface RouteProps {
  params: Promise<{ publicId: string }>
}

export async function GET(_req: Request, { params }: RouteProps) {
  const { publicId } = await params
  const valid = isPublicId(publicId)
  const stats = valid && isRedisConfigured() ? await playerStats(publicId).catch(() => null) : null
  const fonts = await ogFonts()
  const name = valid ? playerName(publicId) : 'Who goes further?'
  const line = stats ? scoreLine(stats) : 'Two pump.fun coins, 24 hours'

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
          <span style={{ fontWeight: 800 }}>solborn.xyz/race</span>
          <span style={{ color: '#555555' }}>(Who goes further?)</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 120, fontWeight: 900, lineHeight: 0.9, letterSpacing: -5 }}>
            {name.toUpperCase()}
          </div>
          <div style={{ display: 'flex', marginTop: 28, fontSize: 48, fontWeight: 700, color: '#3a3a3a' }}>{line}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 28, fontWeight: 700 }}>
          <div style={{ display: 'flex', width: 96, height: 12, background: '#1f4bff' }} />
          <span>Two pump.fun coins. 24 hours. Call the one that goes further.</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts },
  )
}
