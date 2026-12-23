'use client'

import { useEffect, useRef, useState } from 'react'
import { outlineButton } from '@/components/kit/styles'
import { GRID, petPixels, type PetMood, type PetStage } from '@/lib/pet/sprite'
import { joyHearts, patsLine } from '@/lib/pet/state'

const INK = { k: '#0A0A0A', b: '#1F4BFF', w: '#FFFFFF' } as const

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']

function PetSprite({ stage, mood, variant, frame }: { stage: PetStage; mood: PetMood; variant: number; frame: 0 | 1 }) {
  return (
    <svg viewBox={`0 0 ${GRID} ${GRID}`} shapeRendering="crispEdges" className="block h-full w-full" aria-hidden>
      {petPixels({ stage, mood, variant, frame }).map((p) => (
        <rect key={`${p.x},${p.y}`} x={p.x} y={p.y} width={1} height={1} fill={INK[p.ink]} />
      ))}
    </svg>
  )
}

function Heart({ full, color = '#0A0A0A', size = 3 }: { full: boolean; color?: string; size?: number }) {
  return (
    <svg width={7 * size} height={6 * size} viewBox="0 0 7 6" shapeRendering="crispEdges" aria-hidden>
      {HEART.flatMap((row, y) =>
        [...row].map((ch, x) =>
          ch === '#' ? <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} fill={full ? color : '#DADADA'} /> : null,
        ),
      )}
    </svg>
  )
}

function Hearts({ label, n }: { label: string; n: number }) {
  return (
    <div className="flex items-center gap-3">
      <dt className="text-sm text-[#555555]">{label}</dt>
      <dd className="m-0 flex gap-1" aria-label={`${n} of 4`}>
        {[0, 1, 2, 3].map((i) => (
          <Heart key={i} full={i < n} />
        ))}
      </dd>
    </div>
  )
}

export interface CoinPetProps {
  subdomain: string
  ticker: string
  stage: PetStage
  mood: PetMood
  variant: number
  fed: number
  pats: number
  stageText: string
  moodText: string
}

/** The coin's pixel pet: animated, with Pet and Play buttons that count toward today's Joy. */
export function CoinPet({ subdomain, ticker, stage, mood, variant, fed, pats: initialPats, stageText, moodText }: CoinPetProps) {
  const [frame, setFrame] = useState<0 | 1>(0)
  const [pats, setPats] = useState(initialPats)
  const [cheer, setCheer] = useState(false)
  const [jump, setJump] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), mood === 'asleep' ? 1400 : 650)
    return () => clearInterval(t)
  }, [mood])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  function later(fn: () => void, ms: number) {
    timers.current.push(setTimeout(fn, ms))
  }

  async function act(kind: 'pet' | 'play') {
    setNote(null)
    if (kind === 'pet') {
      setCheer(true)
      later(() => setCheer(false), 1200)
    } else {
      setJump(true)
      later(() => setJump(false), 220)
      later(() => setJump(true), 440)
      later(() => setJump(false), 660)
    }
    setPats((n) => n + 1)
    try {
      const res = await fetch(`/api/pet/${subdomain}`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (res.ok && typeof body.pats === 'number') setPats(body.pats)
      else {
        setPats((n) => Math.max(0, n - 1))
        setNote(body?.error === 'rate-limited' ? 'That’s plenty of pats for now. Come back later.' : 'Couldn’t count that one. Try again.')
      }
    } catch {
      setPats((n) => Math.max(0, n - 1))
      setNote('Couldn’t count that one. Try again.')
    }
  }

  const shownMood: PetMood = cheer && stage > 0 ? 'happy' : mood

  return (
    <div className="flex flex-wrap items-start gap-x-10 gap-y-8">
      <div className="relative aspect-square w-[clamp(200px,24vw,264px)] flex-none border-[1.5px] border-[#0A0A0A] bg-white">
        <div className="absolute inset-x-0 bottom-[7%] border-t-2 border-dotted border-[#DADADA]" />
        <div
          className="absolute inset-0 transition-transform duration-200 ease-out"
          style={{ transform: jump ? 'translateY(-12%)' : 'none' }}
          role="img"
          aria-label={`$${ticker}'s pet. ${stageText}. ${moodText}`}
        >
          <PetSprite stage={stage} mood={shownMood} variant={variant} frame={frame} />
        </div>
        {cheer && (
          <div className="pointer-events-none absolute left-1/2 top-[6%] -translate-x-1/2 animate-[petHeart_1.2s_steps(4)_forwards]">
            <Heart full color="#1F4BFF" size={4} />
          </div>
        )}
      </div>

      <div className="min-w-[260px] flex-1">
        <p className="text-[clamp(20px,2vw,26px)] font-bold tracking-[-0.01em]">{stageText}</p>
        <p className="mt-1 text-lg text-[#3A3A3A]">{moodText}</p>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          <Hearts label="Fed" n={fed} />
          <Hearts label="Joy" n={joyHearts(pats)} />
        </dl>
        <div className="mt-7 flex gap-3">
          <button type="button" className={outlineButton} onClick={() => act('pet')}>
            Pet
          </button>
          <button type="button" className={outlineButton} onClick={() => act('play')}>
            Play
          </button>
        </div>
        <p className="mt-4 text-sm text-[#555555]" aria-live="polite">
          {note ?? patsLine(pats)}
        </p>
      </div>
    </div>
  )
}
