'use client'

import { useState } from 'react'

/** Small "Report this picture" link under a coin picture. */
export function ReportPicture({ imageId, slug }: { imageId: string; slug: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')

  async function report() {
    setState('sending')
    try {
      const res = await fetch('/api/report-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageId, slug }),
      })
      setState(res.ok ? 'sent' : 'failed')
    } catch {
      setState('failed')
    }
  }

  if (state === 'sent') return <p className="mt-2 text-xs text-[#555555]">Thanks. We’ll take a look.</p>
  return (
    <button
      type="button"
      className="mt-2 text-xs text-[#555555] underline underline-offset-2 disabled:opacity-60"
      disabled={state === 'sending'}
      onClick={() => void report()}
    >
      {state === 'failed' ? 'Couldn’t send. Try again' : 'Report this picture'}
    </button>
  )
}
