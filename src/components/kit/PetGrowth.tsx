'use client'

/**
 * The home page's one reason to launch here: the coin's pet, played through
 * its stages with the same sprite the coin pages use. Rules only, no numbers
 * about real coins. Holds still on the grown pet under reduced motion.
 */

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { PetSprite } from '@/components/pet/PetBits'
import type { PetMood, PetStage } from '@/lib/pet/sprite'

const STAGES: { stage: PetStage; mood: PetMood; name: string; when: string }[] = [
  { stage: 0, mood: 'calm', name: 'Egg', when: 'before launch' },
  { stage: 1, mood: 'happy', name: 'Hatchling', when: 'live on pump.fun' },
  { stage: 2, mood: 'happy', name: 'Kid', when: '25% of the curve sold' },
  { stage: 3, mood: 'happy', name: 'Teen', when: '50% sold' },
  { stage: 4, mood: 'happy', name: 'Grown', when: '75% sold' },
  { stage: 5, mood: 'happy', name: 'Crown', when: 'graduated to PumpSwap' },
]

const STEP_MS = 1400
const VARIANT = 3
const noop = () => () => {}
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function PetGrowth() {
  const [i, setI] = useState(0)
  const [frame, setFrame] = useState<0 | 1>(0)
  const still = useSyncExternalStore(noop, reducedMotion, () => false)

  useEffect(() => {
    if (still) return
    const step = setInterval(() => setI((n) => (n + 1) % STAGES.length), STEP_MS)
    const blink = setInterval(() => setFrame((f) => (f ? 0 : 1)), 450)
    return () => {
      clearInterval(step)
      clearInterval(blink)
    }
  }, [still])

  const s = STAGES[still ? STAGES.length - 1 : i]

  return (
    <section className="mb-[clamp(56px,7vw,104px)] grid items-center gap-x-16 gap-y-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="flex items-end gap-6">
        <div className="h-[clamp(160px,22vw,240px)] w-[clamp(160px,22vw,240px)] flex-none border-[1.5px] border-[#0A0A0A] p-5">
          <PetSprite stage={s.stage} mood={s.mood} variant={VARIANT} frame={frame} />
        </div>
        <div className="pb-1" aria-live="off">
          <div className="text-2xl font-black tracking-[-0.02em]">{s.name}</div>
          <div className="text-sm text-[#555555]">{s.when}</div>
        </div>
      </div>
      <div>
        <p className="mb-3 text-sm text-[#555555]">(Why launch here)</p>
        <h2 className="text-[clamp(32px,4.4vw,60px)] font-black uppercase leading-[0.92] tracking-[-0.04em]">
          Your coin gets a pet
        </h2>
        <p className="mt-5 max-w-[520px] text-lg leading-snug text-[#3A3A3A]">
          It hatches the moment the coin goes live and grows as the curve sells. It gets hungry when trading
          stops, and anyone can pet it from the coin&apos;s page, no wallet needed. It also gets a house in
          the{' '}
          <Link href="/village" className="font-medium underline underline-offset-4">
            village
          </Link>
          , which moves to a new district as the coin grows.
        </p>
      </div>
    </section>
  )
}
