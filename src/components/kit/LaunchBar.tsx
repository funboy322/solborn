'use client'

/**
 * On small screens the launch panel sits below the whole kit. This bar keeps
 * a way to it on screen, and steps aside once the panel is in view.
 */

import { useEffect, useState } from 'react'

export function LaunchBar({ ticker }: { ticker: string }) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const panel = document.getElementById('launch')
    if (!panel) return
    const seen = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top > 0))
    seen.observe(panel)
    return () => seen.disconnect()
  }, [])

  if (!show) return null
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-[#0A0A0A] bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden">
      <a
        href="#launch"
        className="flex min-h-[52px] items-center justify-center bg-[#1F4BFF] px-5 text-center font-bold text-white no-underline"
      >
        {ticker ? `Launch $${ticker}` : 'Go to launch'}
      </a>
    </div>
  )
}
