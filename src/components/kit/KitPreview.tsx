'use client'

/**
 * The coin as visitors will see it: a small copy of its page, with the egg
 * waiting for the launch. Follows every edit. `picture` comes from
 * CoinPicture, which draws it.
 */

import { useEffect, useState } from 'react'
import { PetSprite } from '@/components/pet/PetBits'
import { suggestSubdomain, type Kit } from '@/lib/kit'
import { petVariant } from '@/lib/pet/state'

/** Long tickers get a smaller size so they stay on one line. */
function tickerSize(length: number): string {
  if (length <= 5) return 'text-[clamp(56px,7vw,92px)]'
  return length <= 7 ? 'text-[clamp(46px,5vw,64px)]' : 'text-[clamp(34px,3.8vw,48px)]'
}

export function KitPreview({ kit, picture }: { kit: Kit; picture: React.ReactNode }) {
  const [frame, setFrame] = useState<0 | 1>(0)
  const live = Boolean(kit.contractAddress)
  const { brief, landing } = kit
  const subhead = landing.hero.subhead || brief.tagline
  const story = (landing.lore ?? []).find((p) => p.trim()) ?? brief.lore

  useEffect(() => {
    if (live || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setFrame((f) => (f ? 0 : 1)), 600)
    return () => clearInterval(t)
  }, [live])

  return (
    <div className="border-[1.5px] border-[#0A0A0A]">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-6 p-[clamp(20px,3vw,36px)]">
        <div className="min-w-0 flex-[1_1_300px]">
          <p className="m-0 text-sm text-[#555555]">({brief.name})</p>
          <p className={`m-0 mt-2 ${tickerSize(brief.ticker.length)} font-black uppercase leading-[0.88] tracking-[-0.05em] [overflow-wrap:anywhere]`}>
            {`$${brief.ticker || '…'}`}
          </p>
          {subhead && (
            <p className="m-0 mt-5 text-[clamp(18px,1.8vw,22px)] font-medium leading-snug tracking-[-0.01em]">
              {subhead}
            </p>
          )}
        </div>
        <div className="flex-[0_1_260px] max-sm:flex-[1_1_100%]">{picture}</div>
      </div>
      {story && (
        <p className="m-0 border-t border-[#DADADA] px-[clamp(20px,3vw,36px)] py-6 text-base leading-relaxed text-[#3A3A3A]">
          {story}
        </p>
      )}
      {!live && (
        <div className="flex items-center gap-5 border-t border-[#DADADA] px-[clamp(20px,3vw,36px)] py-4">
          <div className="h-20 w-20 flex-none">
            <PetSprite
              stage={0}
              mood="calm"
              variant={petVariant(kit.subdomain ?? suggestSubdomain(brief.ticker))}
              frame={frame}
            />
          </div>
          <p className="m-0 text-base leading-snug">
            <span className="font-bold">Its pet is still in the egg.</span> It hatches when you launch.
          </p>
        </div>
      )}
    </div>
  )
}
