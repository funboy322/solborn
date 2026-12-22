/** Default 1200x630 share card for solborn.xyz. */
import { ImageResponse } from 'next/og'
import { LAUNCH_FEE_SOL } from '@/lib/launch-fee'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'

export const runtime = 'nodejs'
export const dynamic = 'force-static'

export async function GET() {
  const tagline = `Name, ticker, lore, landing page, thread · ${LAUNCH_FEE_SOL} SOL per launch`
  const fonts = await ogFonts(`SOLBORN Solana · pump.fun One line in. A coin on pump.fun. ${tagline}`)
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: '#ffffff',
          color: '#0a0a0a',
          fontFamily: OG_FONT_FAMILY,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 800 }}>
          <span>SOLBORN</span>
          <span style={{ color: '#555555', fontWeight: 500 }}>Solana · pump.fun</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 104, fontWeight: 900, lineHeight: 0.95, letterSpacing: -4 }}>
            One line in.
          </div>
          <div style={{ display: 'flex', fontSize: 104, fontWeight: 900, lineHeight: 0.95, letterSpacing: -4 }}>
            A coin on pump.fun.
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 28 }}>
          <div style={{ display: 'flex', width: 96, height: 12, background: '#1f4bff' }} />
          <span>{tagline}</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts },
  )
}
