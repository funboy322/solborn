/**
 * Share card for a race player: their made-up name, score and pixel pet, 1200x630.
 */
import { ImageResponse } from 'next/og'
import { isRedisConfigured } from '@/lib/redis'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { isPublicId, playerName, scoreLine } from '@/lib/race'
import { playerStats, recentPicks } from '@/lib/race-store'
import { playerPetNow } from '@/lib/pet/player-pet'
import { petSvg } from '@/lib/pet/sprite'

export const runtime = 'nodejs'
export const revalidate = 600

interface RouteProps {
  params: Promise<{ publicId: string }>
}

const PET = 432

export async function GET(_req: Request, { params }: RouteProps) {
  const { publicId } = await params
  const valid = isPublicId(publicId)
  const [stats, picks] =
    valid && isRedisConfigured()
      ? await Promise.all([playerStats(publicId).catch(() => null), recentPicks(publicId, 20).catch(() => [])])
      : [null, []]
  if (stats && !stats.firstAt && picks.length) stats.firstAt = Math.min(...picks.map((p) => p.pickedAt))
  const fonts = await ogFonts()
  const name = valid ? playerName(publicId) : 'Who goes further?'
  const line = stats ? scoreLine(stats) : 'Two pump.fun coins, 24 hours'
  const pet = valid ? playerPetNow(publicId, stats ?? { won: 0 }) : null
  const petUrl = pet
    ? `data:image/svg+xml;base64,${Buffer.from(petSvg({ stage: pet.stage, mood: pet.mood, variant: pet.variant, frame: 0 }, 18)).toString('base64')}`
    : null

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#ffffff', fontFamily: OG_FONT_FAMILY }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '56px 48px 56px 72px',
            color: '#0a0a0a',
          }}
        >
          <div style={{ display: 'flex', fontSize: 28, fontWeight: 800 }}>solborn.xyz/race</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 96, fontWeight: 900, lineHeight: 0.92, letterSpacing: -4 }}>
              {name.toUpperCase()}
            </div>
            <div style={{ display: 'flex', marginTop: 28, fontSize: 40, fontWeight: 700, color: '#3a3a3a' }}>{line}</div>
            {pet && <div style={{ display: 'flex', marginTop: 10, fontSize: 30, color: '#555555' }}>{pet.stageText}</div>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 26, fontWeight: 700 }}>
            <div style={{ display: 'flex', width: 96, height: 12, background: '#1f4bff' }} />
            <span>Two pump.fun coins, 24 hours. Who goes further?</span>
          </div>
        </div>
        {petUrl && (
          <div style={{ display: 'flex', alignItems: 'center', paddingRight: 72 }}>
            <div style={{ display: 'flex', border: '3px solid #0a0a0a', width: PET, height: PET }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={petUrl} alt="" width={PET - 6} height={PET - 6} />
            </div>
          </div>
        )}
      </div>
    ),
    { width: 1200, height: 630, fonts },
  )
}
