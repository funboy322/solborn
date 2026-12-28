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
    <section className="flex min-w-0 flex-[999_1_480px] flex-wrap items-center gap-x-[clamp(24px,3vw,48px)] gap-y-6 border-[1.5px] border-[#0A0A0A] p-[clamp(20px,2.6vw,36px)]">
      <div className="flex flex-none items-end gap-5 sm:block">
        <div className="h-[clamp(130px,20vw,250px)] w-[clamp(130px,20vw,250px)]">
          <PetSprite stage={s.stage} mood={s.mood} variant={VARIANT} frame={frame} />
        </div>
        <div className="min-h-12 pb-1 sm:mt-3" aria-live="off">
          <div className="text-2xl font-black leading-tight tracking-[-0.02em]">{s.name}</div>
          <div className="text-sm text-[#555555]">{s.when}</div>
        </div>
      </div>
      <div className="min-w-0 flex-[1_1_280px]">
        <h2 className="text-[clamp(30px,3.6vw,52px)] font-black uppercase leading-[0.92] tracking-[-0.04em] [word-spacing:0.06em]">
          Then it gets a pet
        </h2>
        <p className="mb-0 mt-4 max-w-[460px] text-[clamp(16px,1.3vw,18px)] leading-snug text-[#3A3A3A]">
          It hatches when the coin goes live and grows as the curve sells. When trading stops, it gets hungry.
          Anyone can pet it, no wallet needed, and it has a house in the{' '}
          <Link href="/village" className="font-medium underline underline-offset-4">
            village
          </Link>
          .
        </p>
      </div>
    </section>
  )
}
