'use client'

import { useEffect, useState } from 'react'
import { GRID, petPixels, type PetMood, type PetStage } from '@/lib/pet/sprite'
import { HAT_ART, artPixels } from '@/components/village/draw'

/** The sprite in the page's colours: on a dark page the pet is drawn in light lines. */
const PET_INK = { k: 'var(--color-ink)', b: 'var(--color-accent-ink)', w: 'var(--color-page)' }
const BETA_INK = { ...PET_INK, b: 'var(--color-beta)' }

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']

export function PetSprite({
  stage,
  mood,
  variant,
  frame,
  beta = false,
  hat = null,
}: {
  stage: PetStage
  mood: PetMood
  variant: number
  frame: 0 | 1
  beta?: boolean
  /** A village hat worn on its head. */
  hat?: string | null
}) {
  const ink = beta ? BETA_INK : PET_INK
  const pixels = petPixels({ stage, mood, variant, frame, beta })
  const art = hat ? HAT_ART[hat] : undefined
  const worn = art ? artPixels(art, GRID / 2, Math.min(...pixels.map((p) => p.y)) + 2) : []
  return (
    <svg viewBox={`0 0 ${GRID} ${GRID}`} shapeRendering="crispEdges" className="block h-full w-full overflow-visible" aria-hidden>
      {pixels.map((p) => (
        <rect key={`${p.x},${p.y}`} x={p.x} y={p.y} width={1} height={1} fill={ink[p.ink]} />
      ))}
      {worn.map((p, i) => (
        <rect key={`hat${i}`} x={p.x} y={p.y} width={1} height={1} fill={p.c} />
      ))}
    </svg>
  )
}

export function Heart({ full, color = 'var(--color-ink)', size = 3 }: { full: boolean; color?: string; size?: number }) {
  return (
    <svg width={7 * size} height={6 * size} viewBox="0 0 7 6" shapeRendering="crispEdges" aria-hidden>
      {HEART.flatMap((row, y) =>
        [...row].map((ch, x) =>
          ch === '#' ? <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} fill={full ? color : 'var(--color-line)'} /> : null,
        ),
      )}
    </svg>
  )
}

export function Hearts({ label, n }: { label: string; n: number }) {
  return (
    <div className="flex items-center gap-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="m-0 flex gap-1" aria-label={`${n} of 4`}>
        {[0, 1, 2, 3].map((i) => (
          <Heart key={i} full={i < n} />
        ))}
      </dd>
    </div>
  )
}

/**
 * The pet's square LCD screen: the sprite bobbing on a dotted ground line.
 * `jump` lifts it, `cheer` floats a heart over it.
 */
export function PetScreen({
  stage,
  mood,
  variant,
  label,
  jump = false,
  cheer = false,
  beta = false,
  hat = null,
  className = 'w-[clamp(200px,24vw,264px)]',
}: {
  stage: PetStage
  mood: PetMood
  variant: number
  label: string
  jump?: boolean
  cheer?: boolean
  beta?: boolean
  hat?: string | null
  className?: string
}) {
  const [frame, setFrame] = useState<0 | 1>(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), mood === 'asleep' ? 1400 : 650)
    return () => clearInterval(t)
  }, [mood])
  return (
    <div className={`relative aspect-square flex-none border-[1.5px] border-ink bg-page ${className}`}>
      <div className="absolute inset-x-0 bottom-[7%] border-t-2 border-dotted border-line" />
      <div
        className="absolute inset-0 transition-transform duration-200 ease-out"
        style={{ transform: jump ? 'translateY(-12%)' : 'none' }}
        role="img"
        aria-label={label}
      >
        <PetSprite stage={stage} mood={mood} variant={variant} frame={frame} beta={beta} hat={hat} />
      </div>
      {cheer && (
        <div className="pointer-events-none absolute left-1/2 top-[6%] -translate-x-1/2 animate-[petHeart_1.2s_steps(4)_forwards]">
          <Heart full color={beta ? 'var(--color-ink)' : 'var(--color-accent-ink)'} size={4} />
        </div>
      )}
    </div>
  )
}
