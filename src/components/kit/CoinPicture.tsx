'use client'

import { useEffect, useRef, useState } from 'react'
import { drawCoinPicture, kitErrorMessage } from '@/lib/kit-api'
import { useKitStore } from '@/lib/kit-store'
import { IMAGE_LIMIT_PER_HOUR, coinImagePath } from '@/lib/coin-image'
import type { Kit } from '@/lib/kit'
import { Section } from './Section'
import { accentButton, outlineButton } from './styles'

/** sessionStorage flag: the first picture for this kit was already requested. */
const autoKey = (id: string) => `solborn-drawn-${id}`

export function CoinPicture({ kit }: { kit: Kit }) {
  const editKit = useKitStore((s) => s.editKit)
  const live = Boolean(kit.contractAddress)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Pictures drawn in this visit, newest first, so a creator can go back to one.
  const [drawn, setDrawn] = useState<string[]>(kit.imageId ? [kit.imageId] : [])
  const started = useRef(false)

  async function draw() {
    setBusy(true)
    setError(null)
    const res = await drawCoinPicture(kit.brief, kit.idea)
    setBusy(false)
    if (!res.ok) {
      setError(
        res.error === 'rate-limited'
          ? `You have drawn ${IMAGE_LIMIT_PER_HOUR} pictures this hour. Try again in ${Math.max(1, Math.ceil((res.retryInMs ?? 0) / 60_000))} min.`
          : kitErrorMessage(res.error, res.retryInMs),
      )
      return
    }
    setDrawn((d) => [res.value.imageId, ...d.filter((id) => id !== res.value.imageId)].slice(0, 6))
    editKit(kit.id, { imageId: res.value.imageId })
  }

  // A new kit gets its first picture without a click, once per browser tab.
  useEffect(() => {
    // Only fresh drafts: a claimed kit would turn stale and need a Republish.
    if (started.current || live || kit.imageId || kit.subdomain) return
    started.current = true
    try {
      if (sessionStorage.getItem(autoKey(kit.id))) return
      sessionStorage.setItem(autoKey(kit.id), '1')
    } catch {
      return
    }
    void draw()
    // Runs once per kit page; draw() reads the kit at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit.id])

  const current = kit.imageId
  return (
    <Section
      title="(Coin picture)"
      note={
        live
          ? 'Locked: this is the picture your coin launched with.'
          : 'pump.fun shows this picture next to your coin. Draw until one feels right.'
      }
      error={error}
      action={
        live ? undefined : (
          <button
            type="button"
            className={current ? outlineButton : accentButton}
            disabled={busy}
            onClick={() => void draw()}
          >
            {busy ? 'Drawing…' : current ? 'Draw another' : 'Draw it'}
          </button>
        )
      }
    >
      <div className="flex flex-wrap items-end gap-6">
        <div
          className="relative flex aspect-square w-full max-w-[360px] items-center justify-center overflow-hidden bg-[#F2F2F2]"
          aria-busy={busy}
        >
          {current ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coinImagePath(current)}
              alt={`Picture for $${kit.brief.ticker}`}
              className={`h-full w-full object-cover transition-opacity duration-300 ${busy ? 'opacity-40' : ''}`}
            />
          ) : (
            <span className="px-6 text-center text-[clamp(36px,6vw,64px)] font-black uppercase leading-none tracking-[-0.04em] [overflow-wrap:anywhere]">
              {`$${kit.brief.ticker || '…'}`}
            </span>
          )}
          {busy && (
            <span className="absolute bottom-0 left-0 bg-[#0A0A0A] px-3 py-1.5 text-sm font-bold text-white">
              Drawing ${kit.brief.ticker}…
            </span>
          )}
        </div>
        {drawn.length > 1 && !live && (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm text-[#555555]">Earlier drawings</p>
            <ul className="flex flex-wrap gap-2">
              {drawn.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={id === current ? 'Picture in use' : 'Use this picture'}
                    aria-pressed={id === current}
                    disabled={busy}
                    onClick={() => editKit(kit.id, { imageId: id })}
                    className={`block h-16 w-16 overflow-hidden outline-offset-2 ${
                      id === current ? 'outline outline-[1.5px] outline-[#1F4BFF]' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={coinImagePath(id)} alt="" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  )
}
