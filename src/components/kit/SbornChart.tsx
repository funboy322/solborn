'use client'

import { useEffect, useRef, useState } from 'react'
import { useTheme } from '@/lib/hooks/useTheme'
import { SBORN_PAIR_ADDRESS } from '@/lib/sborn'

const EMBED = new URLSearchParams({
  embed: '1',
  chartType: 'marketCap',
  chartStyle: '1',
  interval: '15',
  chartLeftToolbar: '0',
  chartDefaultOnMobile: '1',
  loadChartSettings: '0',
  trades: '1',
  tabs: '0',
  info: '1',
})

/**
 * $SBORN on DexScreener: price, chart and trades. The embed makes over a
 * hundred requests and loading="lazy" starts it far too early, so it is only
 * added when the reader gets near it.
 */
export function SbornChart() {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const theme = useTheme()

  useEffect(() => {
    if (!box.current) return
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setNear(true)
        seen.disconnect()
      },
      { rootMargin: '300px' },
    )
    seen.observe(box.current)
    return () => seen.disconnect()
  }, [])

  return (
    <div ref={box} className="h-[720px] w-full border-[1.5px] border-ink bg-wash max-sm:h-[620px]">
      {near && (
        <iframe
          src={`https://dexscreener.com/solana/${SBORN_PAIR_ADDRESS}?${EMBED}&theme=${theme}&chartTheme=${theme}`}
          title="$SBORN live chart on DexScreener"
          className="block h-full w-full border-0"
        />
      )}
    </div>
  )
}
