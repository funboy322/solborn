/**
 * Share card for the weekly bear, 1200x630. X keeps a picture for days, so it
 * shows the bear's full health and not what is left of it.
 */
import { ImageResponse } from 'next/og'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { isRedisConfigured } from '@/lib/redis'
import { bearDots } from '@/lib/village/bear-art'
import { bearBrief } from '@/lib/village/bear-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BOX = { w: 92, h: 70 }

function bearSvg(down: boolean): string {
  const dots = bearDots(down ? 'asleep' : 'roar')
  const rects = dots.map((d) => `<rect x="${d.x + BOX.w / 2}" y="${BOX.h - 1 - d.y}" width="1" height="1" fill="${d.c}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BOX.w} ${BOX.h}" shape-rendering="crispEdges">${rects}</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

export async function GET() {
  const [bear, fonts] = await Promise.all([isRedisConfigured() ? bearBrief().catch(() => null) : null, ogFonts()])
  const down = bear?.down ?? false
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#ffffff', color: '#0a0a0a', fontFamily: OG_FONT_FAMILY }}>
        <div style={{ position: 'absolute', left: 64, top: 48, display: 'flex', fontSize: 28, fontWeight: 700 }}>solborn.xyz/village/bear</div>
        <div style={{ position: 'absolute', left: 58, top: 146, width: 640, display: 'flex', flexDirection: 'column', fontSize: 92, fontWeight: 900, lineHeight: 0.92, letterSpacing: -5 }}>
          <span>{down ? 'THE BEAR' : 'BEAR IN THE'}</span>
          <span>{down ? 'GAVE UP' : 'VILLAGE'}</span>
        </div>
        <div style={{ position: 'absolute', left: 64, bottom: 56, width: 480, display: 'flex', fontSize: 34, fontWeight: 700, lineHeight: 1.25, color: '#3a3a3a' }}>
          {down ? 'Another one walks in on Monday.' : `${bear ? `${bear.hp} health. ` : ''}Every candle your pet survives takes one off.`}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bearSvg(down)} alt="" width={BOX.w * 8} height={BOX.h * 8} style={{ position: 'absolute', right: down ? 0 : -72, bottom: 0 }} />
      </div>
    ),
    { width: 1200, height: 630, fonts },
  )
}
