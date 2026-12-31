/** Share card for a coin's dev check, 1200x630. Without a coin, or when it can't be read, the plain question. */
import { ImageResponse } from 'next/og'
import { STATE_TITLE, devState, pctText, stateLine, type CheckView } from '@/lib/check'
import { checkCoin } from '@/lib/check-server'
import { isMintAddress } from '@/lib/mint-address'
import { OG_FONT_FAMILY, ogFonts } from '@/lib/og-font'
import { petStage, petVariant } from '@/lib/pet/state'
import { petSvg } from '@/lib/pet/sprite'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { getRedis, isRedisConfigured } from '@/lib/redis'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CARDS_PER_HOUR = 120

interface RouteProps {
  params: Promise<{ mint: string }>
}

async function viewOf(req: Request, mint: string): Promise<CheckView | null> {
  if (!isMintAddress(mint) || !isRedisConfigured()) return null
  try {
    if (!(await hitRateLimit(getRedis(), `check-card:${visitorKey(clientIp(req))}`, CARDS_PER_HOUR, 3_600_000)).ok) return null
    return await checkCoin(mint)
  } catch {
    return null
  }
}

export async function GET(req: Request, { params }: RouteProps) {
  const { mint } = await params
  const [view, fonts] = await Promise.all([viewOf(req, mint), ogFonts()])
  const now = Date.now()
  const state = view ? devState(view, now) : 'quiet'
  const mood = state === 'here' ? 'happy' : state === 'silent' ? 'asleep' : 'calm'
  const pet = `data:image/svg+xml;base64,${Buffer.from(
    petSvg({ stage: view ? petStage(true, view.stats) : 3, mood, variant: petVariant(view?.page ?? mint), frame: 0 }, 8),
  ).toString('base64')}`
  const locked = view?.locks?.dev.pct ?? 0
  const facts = view
    ? [
        view.heldPct !== null ? `holds ${pctText(view.heldPct)}` : null,
        view.moves?.sales ? `sold ${pctText(view.moves.soldPct)}` : null,
        locked > 0 ? `locked ${pctText(locked)}` : null,
      ].filter((f): f is string => f !== null)
    : []

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#ffffff', color: '#0a0a0a', fontFamily: OG_FONT_FAMILY }}>
        <div style={{ position: 'absolute', left: 64, right: 64, top: 48, display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 700 }}>
          <span>solborn.xyz/check</span>
          {view && <span>{`$${view.ticker}`}</span>}
        </div>
        <div style={{ position: 'absolute', left: 58, top: 128, width: 800, display: 'flex', fontSize: 128, fontWeight: 900, lineHeight: 0.92, letterSpacing: -6 }}>
          {(view ? STATE_TITLE[state] : 'Is the dev still here?').toUpperCase()}
        </div>
        <div style={{ position: 'absolute', left: 64, right: 380, bottom: 112, display: 'flex', fontSize: 32, fontWeight: 400, lineHeight: 1.25, color: '#3a3a3a' }}>
          {view ? stateLine(view, now) : 'Paste any pump.fun coin.'}
        </div>
        {facts.length > 0 && (
          <div style={{ position: 'absolute', left: 64, bottom: 52, display: 'flex', fontSize: 32, fontWeight: 700, color: '#6b2fd9' }}>
            {`The wallet ${facts.join(', ')}`}
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pet} alt="" width={280} height={280} style={{ position: 'absolute', right: 64, bottom: 52 }} />
      </div>
    ),
    { width: 1200, height: 630, fonts },
  )
}
