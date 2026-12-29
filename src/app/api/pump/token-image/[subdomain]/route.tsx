/**
 * The picture pump.fun shows for the coin. The one the creator drew with
 * Workers AI when there is one (JPEG), otherwise a 500x500 PNG: white card,
 * the ticker in heavy black type, a purple bar. pump.fun fetches it at launch
 * and keeps its own copy, and the drawn picture is frozen once the coin is
 * live, so a cache of a day is safe.
 */
import { ImageResponse } from 'next/og'
import { getProductMirror, isRedisConfigured } from '@/lib/redis'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { isImageId } from '@/lib/coin-image'
import { imageBackend, loadCoinImage } from '@/lib/coin-image-store'

export const runtime = 'nodejs'
export const revalidate = 86400

interface RouteProps {
  params: Promise<{ subdomain: string }>
}

const SIZE = { width: 500, height: 500 }

function tickerSize(text: string): number {
  if (text.length <= 4) return 150
  if (text.length <= 6) return 110
  if (text.length <= 8) return 84
  return 68
}

async function card(label: string) {
  const fonts = await ogFonts()
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#ffffff',
          color: '#0a0a0a',
          fontFamily: OG_FONT_FAMILY,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: tickerSize(label),
            fontWeight: 900,
            letterSpacing: -3,
            lineHeight: 1,
          }}
        >
          {label}
        </div>
        <div style={{ display: 'flex', width: 120, height: 14, marginTop: 36, background: '#6b2fd9' }} />
      </div>
    ),
    { ...SIZE, fonts },
  )
}

export async function GET(_req: Request, { params }: RouteProps) {
  const { subdomain } = await params
  if (!isRedisConfigured()) return card('SOLBORN')
  const mirror = await getProductMirror(subdomain).catch(() => null)
  const imageId = mirror?.project?.memecoinBrief?.imageId
  if (isImageId(imageId)) {
    const backend = await imageBackend()
    const bytes = backend ? await loadCoinImage(backend, imageId).catch(() => null) : null
    if (bytes) {
      return new Response(bytes, {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' },
      })
    }
    // The coin has a drawn picture we can't read right now. Never hand out the
    // ticker card instead: pump.fun would keep that copy for good.
    return new Response('Picture unavailable, try again', { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  const raw = mirror?.project?.memecoinBrief?.ticker
  const ticker = typeof raw === 'string' && raw.trim() ? raw.trim().toUpperCase().slice(0, 10) : null
  return card(ticker ? `$${ticker}` : 'SOLBORN')
}
