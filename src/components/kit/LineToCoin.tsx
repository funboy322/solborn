'use client'

/**
 * The home page's proof: a line someone could type and the coin SolBorn made
 * from it. The three were written and drawn by the live generator and are
 * shown word for word. None of them is a launched coin, and the card says so.
 */

import { useState } from 'react'
import { PetSprite } from '@/components/pet/PetBits'
import { petVariant } from '@/lib/pet/state'

const EXAMPLES = [
  {
    idea: 'a frog that only buys the top',
    ticker: 'TOPFROG',
    name: 'Top Frog',
    tagline: "we don't catch falling knives, we only buy the peak",
    image: '/examples/topfrog.jpg',
  },
  {
    idea: 'a raccoon who runs a night bank',
    ticker: 'NRB',
    name: 'night bank raccoon',
    tagline: 'we only open after dark, bring a bag of trash',
    image: '/examples/nrb.jpg',
  },
  {
    idea: 'a sloth that always sells late',
    ticker: 'LATE',
    name: 'Late Sloth',
    tagline: 'selling the dip while the chart is already gone',
    image: '/examples/late.jpg',
  },
]

export function LineToCoin() {
  const [active, setActive] = useState(0)
  const coin = EXAMPLES[active]

  return (
    <div className="flex min-w-0 flex-[999_1_480px] flex-col border-[1.5px] border-[#0A0A0A]">
      <p className="m-0 border-b border-[#DADADA] px-[clamp(16px,2vw,28px)] py-4 text-base leading-snug">
        <span className="text-[#555555]">Someone types</span> <span className="font-bold">“{coin.idea}”</span>
      </p>
      <div className="flex flex-1 items-center gap-[clamp(16px,2.4vw,32px)] p-[clamp(16px,2vw,28px)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coin.image}
          alt={`Picture drawn for $${coin.ticker}`}
          width={640}
          height={640}
          className="aspect-square w-[42%] max-w-[260px] flex-none bg-[#F2F2F2] object-cover"
        />
        <div className="min-w-0" aria-live="polite">
          <p className="m-0 text-sm text-[#555555]">({coin.name})</p>
          <p className="m-0 mt-1 text-[clamp(30px,5vw,68px)] font-black leading-[0.95] tracking-[-0.045em]">
            ${coin.ticker}
          </p>
          <p className="m-0 mt-3 text-[clamp(15px,1.5vw,19px)] leading-snug">{coin.tagline}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-[#DADADA] px-[clamp(16px,2vw,28px)] py-3">
        <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3 text-sm leading-snug">
          <span className="h-12 w-12 flex-none">
            <PetSprite stage={0} mood="calm" variant={petVariant(coin.ticker.toLowerCase())} frame={0} />
          </span>
          <span>Plus a story, its own page, posts for X and a pet that hatches at launch.</span>
        </div>
        <div className="flex gap-2" role="group" aria-label="More examples">
          {EXAMPLES.map((e, i) => (
            <button
              key={e.ticker}
              type="button"
              aria-label={`Show $${e.ticker}`}
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={`h-12 w-12 overflow-hidden outline-offset-2 ${
                i === active ? 'outline outline-2 outline-[#6B2FD9]' : 'opacity-60 hover:opacity-100'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.image} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      </div>
      <p className="m-0 border-t border-[#DADADA] px-[clamp(16px,2vw,28px)] py-2.5 text-[13px] leading-snug text-[#555555]">
        Made by SolBorn, not edited. Examples only: we haven’t launched these coins.
      </p>
    </div>
  )
}
