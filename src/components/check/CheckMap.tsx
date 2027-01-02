'use client'

/**
 * The wallet map: every big holder as a circle whose size is its share, the
 * dev's pet in the middle, lines where there is a tie. The list beside it
 * holds the same facts for anyone who can't use the picture.
 */

import { useEffect, useMemo, useState } from 'react'
import { outlineButton } from '@/components/kit/styles'
import { petPixels, GRID, type PetMood, type PetStage } from '@/lib/pet/sprite'
import { pctText } from '@/lib/check'
import { checkErrorMessage, loadMap } from '@/lib/check-api'
import { LOCK_ID, devTies, inGroup, layoutMap, mapLines, mapTies, supplyShares, walletLines, type CoinMap, type Share } from '@/lib/check-map'
import { shortWallet as short } from '@/lib/opinions'

const WIDE = { w: 1000, h: 640, cls: 'hidden sm:block' }
const TALL = { w: 400, h: 480, cls: 'sm:hidden' }

export interface Pet {
  stage: PetStage
  mood: PetMood
  variant: number
}

export function CheckMap({ mint, pet, devLockPct }: { mint: string; pet: Pet; devLockPct: number }) {
  const [map, setMap] = useState<CoinMap | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    void loadMap(mint).then((r) => {
      if (!live) return
      if (r.ok) setMap(r.value)
      else setError(r.error)
    })
    return () => {
      live = false
    }
  }, [mint, attempt])

  if (error) {
    return (
      <div className="flex flex-col items-start gap-5">
        <p role="alert" className="m-0 max-w-[640px] text-lg font-bold">
          {checkErrorMessage(error)}
        </p>
        <button
          type="button"
          className={outlineButton}
          onClick={() => {
            setError(null)
            setAttempt((n) => n + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }
  if (!map) {
    return (
      <div className="grid aspect-[5/6] place-items-center border-[1.5px] border-ink sm:aspect-[25/16]">
        <p role="status" className="m-0 text-lg text-muted">
          Tracing the biggest wallets…
        </p>
      </div>
    )
  }
  return <Ready map={map} pet={pet} devLockPct={devLockPct} />
}

function Ready({ map, pet, devLockPct }: { map: CoinMap; pet: Pet; devLockPct: number }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const ties = useMemo(() => devTies(map), [map])
  const shown = picked ?? pinned
  const pin = (id: string) => setPinned((was) => (was === id ? null : id))

  return (
    <>
      <ul className="m-0 mb-8 flex max-w-[900px] list-none flex-col gap-1.5 p-0 text-[clamp(20px,2.1vw,28px)] font-bold leading-tight tracking-[-0.02em]">
        {mapLines(map).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>

      <SupplyStrip shares={supplyShares(map)} />

      <div className="mt-8 border-[1.5px] border-ink lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative min-w-0">
          {[WIDE, TALL].map((size) => (
            <Drawing key={size.w} size={size} map={map} pet={pet} devLockPct={devLockPct} ties={ties} shown={shown} onHover={setPicked} onPin={pin} />
          ))}
          <Legend map={map} ties={ties} devLockPct={devLockPct} />
        </div>
        <div className="border-t-[1.5px] border-ink lg:border-l-[1.5px] lg:border-t-0">
          <Details map={map} shown={shown} devLockPct={devLockPct} />
          <ol className="m-0 max-h-[430px] list-none overflow-y-auto border-t border-line p-0">
            {map.wallets.map((w, i) => (
              <li key={w.wallet}>
                <button
                  type="button"
                  aria-pressed={pinned === w.wallet}
                  onClick={() => pin(w.wallet)}
                  onMouseEnter={() => setPicked(w.wallet)}
                  onMouseLeave={() => setPicked(null)}
                  onFocus={() => setPicked(w.wallet)}
                  onBlur={() => setPicked(null)}
                  className={`flex min-h-11 w-full items-center gap-3 px-5 text-left text-base ${shown === w.wallet ? 'bg-wash' : ''}`}
                >
                  <span className="w-6 flex-none tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{short(w.wallet)}</span>
                  {ties.has(w.wallet) && <span className="text-sm font-bold text-accent-ink">tied to dev</span>}
                  {!ties.has(w.wallet) && inGroup(map, w.wallet) && <span className="text-sm text-muted">tied</span>}
                  <span className="flex-none tabular-nums font-bold">{pctText(w.pct)}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  )
}

function Details({ map, shown, devLockPct }: { map: CoinMap; shown: string | null; devLockPct: number }) {
  const w = map.wallets.find((x) => x.wallet === shown)
  const source = map.groups.find((g) => g.source === shown && g.from === 'outside')
  let title = 'The biggest wallets'
  let lines = ['Pick a circle, or a wallet below.']
  if (w) {
    title = `${short(w.wallet)} holds ${pctText(w.pct)}`
    lines = walletLines(map, w.wallet, short)
  } else if (shown && shown === map.dev) {
    title = `The dev holds ${pctText(map.supply.dev)}`
    lines = [short(shown)]
  } else if (shown === LOCK_ID) {
    title = `The dev locked ${pctText(devLockPct)}`
    lines = ['These coins can’t move until the lock opens.']
  } else if (source) {
    title = `${short(source.source)} holds none of the top spots`
    lines = [`It sent the first SOL to ${source.members.length} wallets on this map.`]
  }
  const address = w?.wallet ?? source?.source ?? (shown === map.dev ? map.dev : null)
  return (
    <div className="flex min-h-[148px] flex-col gap-1.5 p-5">
      <p className="m-0 text-lg font-bold leading-snug">{title}</p>
      {lines.map((l) => (
        <p key={l} className="m-0 text-base leading-snug text-soft [overflow-wrap:anywhere]">
          {l}
        </p>
      ))}
      {address && (
        <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noopener noreferrer" className="mt-auto text-sm font-bold underline underline-offset-4">
          Open on Solscan
        </a>
      )}
    </div>
  )
}

function Drawing({
  size,
  map,
  pet,
  devLockPct,
  ties,
  shown,
  onHover,
  onPin,
}: {
  size: typeof WIDE
  map: CoinMap
  pet: Pet
  devLockPct: number
  ties: Set<string>
  shown: string | null
  onHover: (id: string | null) => void
  onPin: (id: string) => void
}) {
  const spots = useMemo(() => layoutMap(map, devLockPct, size.w, size.h), [map, devLockPct, size])
  const lines = useMemo(() => mapTies(map, devLockPct), [map, devLockPct])
  const at = new Map(spots.map((s) => [s.id, s]))
  const near = new Set(shown ? [shown, ...lines.filter((l) => l.a === shown || l.b === shown).flatMap((l) => [l.a, l.b])] : [])
  const dim = (...ids: string[]) => (shown && !ids.every((id) => near.has(id)) ? 0.25 : 1)
  return (
    <svg viewBox={`0 0 ${size.w} ${size.h}`} className={`w-full ${size.cls}`} aria-hidden>
      {lines.map((l) => {
        const [a, b] = [at.get(l.a), at.get(l.b)]
        if (!a || !b) return null
        const ours = l.a === map.dev || l.b === map.dev || (ties.has(l.a) && ties.has(l.b))
        return (
          <line
            key={`${l.a}${l.b}${l.why}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            className="map-line transition-opacity"
            stroke={ours ? 'var(--color-accent-ink)' : 'var(--color-ink)'}
            strokeWidth={2}
            strokeDasharray={l.why === 'sol' ? '2 6' : undefined}
            strokeLinecap="round"
            opacity={dim(l.a, l.b)}
          />
        )
      })}
      {spots.map((s, i) => {
        const w = map.wallets.find((x) => x.wallet === s.id)
        const tied = ties.has(s.id)
        const fill = tied ? 'var(--color-accent)' : w && inGroup(map, s.id) ? 'var(--color-ink)' : 'var(--color-wash)'
        const words = tied ? '#ffffff' : w && inGroup(map, s.id) ? 'var(--color-page)' : 'var(--color-ink)'
        const pct = w?.pct ?? (s.kind === 'lock' ? devLockPct : null)
        return (
          <g
            key={s.id}
            className="map-spot cursor-pointer transition-opacity"
            style={{ animationDelay: `${Math.min(i * 28, 600)}ms` }}
            opacity={dim(s.id)}
            onMouseEnter={() => onHover(s.id)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onPin(s.id)}
          >
            <circle cx={s.x} cy={s.y} r={Math.max(s.r, 18)} fill="transparent" />
            {s.kind === 'dev' ? (
              <DevSpot x={s.x} y={s.y} r={s.r} pet={pet} />
            ) : s.kind === 'source' ? (
              <rect x={s.x - s.r} y={s.y - s.r} width={s.r * 2} height={s.r * 2} fill="var(--color-ink)" />
            ) : s.kind === 'lock' ? (
              <circle cx={s.x} cy={s.y} r={s.r} fill="var(--color-page)" stroke="var(--color-accent-ink)" strokeWidth={2} strokeDasharray="6 5" />
            ) : (
              <circle cx={s.x} cy={s.y} r={s.r} fill={fill} stroke={tied ? 'var(--color-accent)' : 'var(--color-ink)'} strokeWidth={shown === s.id ? 3 : 1.5} />
            )}
            {pct !== null && s.r >= 21 && (
              <text
                x={s.x}
                y={s.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={Math.min(s.r * 0.5, 26)}
                fontWeight={700}
                fill={words}
                pointerEvents="none"
              >
                {s.kind === 'lock' && s.r >= 44 ? (
                  <>
                    <tspan x={s.x} dy="-0.45em">{pctText(pct)}</tspan>
                    <tspan x={s.x} dy="1.15em" fontWeight={500}>locked</tspan>
                  </>
                ) : (
                  pctText(pct)
                )}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

const PET_FILL = { k: 'var(--color-ink)', b: 'var(--color-accent-ink)', w: 'var(--color-page)' }

function DevSpot({ x, y, r, pet }: { x: number; y: number; r: number; pet: Pet }) {
  const cell = (r * 1.25) / GRID
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="var(--color-page)" stroke="var(--color-accent-ink)" strokeWidth={4} />
      <g transform={`translate(${x - (cell * GRID) / 2} ${y - (cell * GRID) / 2}) scale(${cell})`} shapeRendering="crispEdges">
        {petPixels({ ...pet, frame: 0 }).map((p) => (
          <rect key={`${p.x},${p.y}`} x={p.x} y={p.y} width={1} height={1} fill={PET_FILL[p.ink]} />
        ))}
      </g>
    </>
  )
}

function Legend({ map, ties, devLockPct }: { map: CoinMap; ties: Set<string>; devLockPct: number }) {
  const ring = (cls: string) => <span aria-hidden className={`inline-block h-3.5 w-3.5 flex-none rounded-full ${cls}`} />
  const rows: [string, React.ReactNode][] = []
  if (map.dev) rows.push(['The dev', ring('border-[3px] border-accent-ink')])
  rows.push(['A holder', ring('border-[1.5px] border-ink bg-wash')])
  if (ties.size) rows.push(['Tied to the dev', ring('bg-accent')])
  if (map.wallets.some((w) => !ties.has(w.wallet) && inGroup(map, w.wallet))) rows.push(['Tied to each other', ring('bg-ink')])
  if (map.dev && devLockPct > 0) rows.push(['Locked by the dev', ring('border-2 border-dashed border-accent-ink')])
  if (map.groups.some((g) => g.from === 'outside')) rows.push(['Started several wallets', <span key="s" aria-hidden className="inline-block h-3 w-3 flex-none bg-ink" />])
  if (map.groups.length) rows.push(['Sent the first SOL', <span key="l" aria-hidden className="inline-block w-6 flex-none border-t-2 border-dotted border-ink" />])
  if (map.wallets.some((w) => w.gotPct > 0)) rows.push(['Coins from the dev', <span key="c" aria-hidden className="inline-block w-6 flex-none border-t-2 border-accent-ink" />])
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 border-t border-line px-5 py-3.5 text-sm text-soft">
      {rows.map(([name, mark]) => (
        <li key={name} className="flex items-center gap-2">
          {mark}
          {name}
        </li>
      ))}
    </ul>
  )
}

const FILL: Record<Share['key'], string> = {
  pool: 'bg-ink',
  locked: 'bg-accent-ink',
  dev: 'bg-accent',
  top: 'bg-faint',
  programs: 'bg-line',
  rest: 'border-[1.5px] border-ink bg-page',
}

function SupplyStrip({ shares }: { shares: Share[] }) {
  return (
    <div>
      <div aria-hidden className="flex h-9 w-full gap-0.5">
        {shares.map((s) => (
          <div key={s.key} className={`min-w-[3px] ${FILL[s.key]}`} style={{ flex: `${s.pct} 1 0` }} />
        ))}
      </div>
      <dl className="m-0 mt-4 flex flex-wrap gap-x-9 gap-y-3">
        {shares.map((s) => (
          <div key={s.key} className="flex items-baseline gap-2.5">
            <span aria-hidden className={`inline-block h-3 w-3 flex-none ${FILL[s.key]}`} />
            <dt className="text-base text-soft">{s.name}</dt>
            <dd className="m-0 text-base font-bold tabular-nums">{pctText(s.pct)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
