/**
 * Per-coin 1200x630 share card, rendered from the Redis mirror so every
 * `<slug>.solborn.xyz` unfurls with its own ticker on X / Telegram / Discord.
 * When the creator drew a coin picture it fills the right side of the card.
 * Cached for an hour: the text only changes on Republish.
 */
import { ImageResponse } from 'next/og'
import { getProductMirror, isRedisConfigured } from '@/lib/redis'
import { houseMirror } from '@/lib/house-coin'
import { isMintAddress } from '@/lib/mint-address'
import { getCoinStatsBatch } from '@/lib/pump/coin-stats-server'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { imageMime, isImageId } from '@/lib/coin-image'
import { imageBackend, loadCoinImage } from '@/lib/coin-image-store'

export const runtime = 'nodejs'
export const revalidate = 3600

interface RouteProps {
  params: Promise<{ subdomain: string }>
}

const SIZE = { width: 1200, height: 630 }

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

/** Side of the coin picture; the text column gets the rest of the width. */
const PICTURE = 630

/** Long tickers get a smaller size so they stay on one line. */
function tickerSize(text: string, narrow: boolean): number {
  if (narrow) {
    if (text.length <= 5) return 128
    if (text.length <= 7) return 96
    return 72
  }
  if (text.length <= 6) return 200
  if (text.length <= 8) return 160
  return 124
}

/** The drawn picture as a data URL, or null when there is none or it can't be read. */
async function pictureDataUrl(imageId: unknown): Promise<string | null> {
  if (!isImageId(imageId)) return null
  const backend = await imageBackend()
  const bytes = backend ? await loadCoinImage(backend, imageId).catch(() => null) : null
  const mime = bytes && imageMime(new Uint8Array(bytes))
  // The card renderer can't read WebP: such a coin gets the card without its picture.
  return mime && mime !== 'image/webp' ? `data:${mime};base64,${Buffer.from(bytes).toString('base64')}` : null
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
  const house = houseMirror(subdomain)
  if (!house && !isRedisConfigured()) return fallback()
  const mirror = house ?? (await getProductMirror(subdomain).catch(() => null))
  const project = mirror?.project
  if (!project) return fallback()

  const brief = project.memecoinBrief
  const name = (str(project.name) ?? subdomain).slice(0, 40)
  const ticker = `$${(str(brief?.ticker) ?? name).toUpperCase().slice(0, 10)}`
  const tagline = (str(project.tagline) ?? str(project.description) ?? '').slice(0, 120)
  const mint = str(brief?.contractAddress)
  const live = isMintAddress(mint)
  const [fonts, picture, stats] = await Promise.all([
    ogFonts(),
    pictureDataUrl(brief?.imageId),
    mint && live ? getCoinStatsBatch([mint]) : null,
  ])
  const graduated = Boolean(mint && stats?.[mint]?.graduated)

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#ffffff' }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: picture ? '56px 56px 56px 64px' : '56px 72px',
            background: '#ffffff',
            color: '#0a0a0a',
            fontFamily: OG_FONT_FAMILY,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, fontSize: 28 }}>
            <span style={{ fontWeight: 800 }}>{subdomain}.solborn.xyz</span>
            {!picture && <span style={{ color: '#555555' }}>({name})</span>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                display: 'flex',
                fontSize: tickerSize(ticker, Boolean(picture)),
                fontWeight: 900,
                lineHeight: 0.9,
                letterSpacing: -6,
              }}
            >
              {ticker}
            </div>
            {tagline && (
              <div
                style={{
                  display: 'flex',
                  marginTop: 24,
                  fontSize: picture ? 30 : 36,
                  fontWeight: 600,
                  color: '#3a3a3a',
                }}
              >
                {tagline}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 28, fontWeight: 700 }}>
            <div style={{ display: 'flex', width: 96, height: 12, background: '#1f4bff' }} />
            <span>{graduated ? 'Graduated to PumpSwap' : live ? 'Live on pump.fun' : 'Not launched yet'}</span>
          </div>
        </div>
        {picture && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" width={PICTURE} height={PICTURE} style={{ width: PICTURE, height: PICTURE }} />
        )}
      </div>
    ),
    { ...SIZE, fonts },
  )
}
