'use client'

import { useEffect, useState } from 'react'

const WORDS = [
  { label: 'Lore', caption: 'SolBorn turns your line into a name, a ticker and a story people can retell.' },
  { label: 'Landing', caption: 'Your coin gets its own page at ticker.solborn.xyz, plus a seven-post thread for X.' },
  { label: 'Launch', caption: 'Deploy on pump.fun from the same screen, signed with any Solana wallet or an email wallet.' },
]

/** Three stacked words; the active one is black. Cycles until clicked; still under reduced motion. */
export function WordCycle() {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => setActive((a) => (a + 1) % WORDS.length), 2400)
    return () => clearInterval(timer)
  }, [paused])

  return (
    <div className="flex min-w-0 flex-[999_1_560px] flex-col">
      {WORDS.map((w, i) => (
        <button
          key={w.label}
          type="button"
          aria-pressed={i === active}
          onClick={() => {
            setActive(i)
            setPaused(true)
          }}
          className={`block text-left text-[clamp(56px,10.5vw,152px)] font-black uppercase leading-[0.9] tracking-[-0.045em] transition-colors duration-300 motion-reduce:transition-none ${
            i === active ? 'text-[#0A0A0A]' : 'text-[#8C8C8C]'
          }`}
        >
          {w.label}
        </button>
      ))}
      <p className="mt-7 min-h-[52px] max-w-[520px] text-lg leading-[1.45] text-[#3A3A3A]" aria-live="polite">
        {WORDS[active].caption}
      </p>
    </div>
  )
}
