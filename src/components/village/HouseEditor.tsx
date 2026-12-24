'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { tracesLine, type Traces } from '@/lib/village/traces'
import type { PetStage } from '@/lib/pet/sprite'
import { pillButton, outlineButton } from '@/components/kit/styles'
import { MARGIN, PLOT_W, ROAD_TOP, SCENE_H, districtOf, houseTier, plotCenter } from '@/lib/village/layout'
import {
  EXTRA_IDS,
  FENCE_IDS,
  GARDEN_IDS,
  LABELS,
  PLAIN_DECOR,
  ROOF_IDS,
  ROOF_PAINT,
  type HouseDecor,
} from '@/lib/village/decor'
import * as D from './draw'

export interface EditorCoin {
  slug: string
  ticker: string
  stage: PetStage
  variant: number
  beta: boolean
}

const W = MARGIN * 2 + PLOT_W
const CROP_TOP = 40
const CROP_H = 148

function Preview({ coin, decor }: { coin: EditorCoin; decor: HouseDecor }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    const scene = document.createElement('canvas')
    scene.width = W
    scene.height = SCENE_H
    const s = scene.getContext('2d')!
    const district = districtOf(coin.stage)
    D.grass(s, W, district, 7)
    D.road(s, W, 7, district === 'graduates')
    D.house(s, 0, { tier: houseTier(coin.stage), variant: coin.variant, beta: coin.beta, house: false, decor }, 0)
    D.signpost(s, 0)
    D.yard(s, 0, decor, 0, houseTier(coin.stage))
    D.pet(s, { stage: coin.stage, mood: coin.stage === 0 ? 'calm' : 'happy', variant: coin.variant, beta: coin.beta }, plotCenter(0) + 22, ROAD_TOP + 18, 0)
    g.imageSmoothingEnabled = false
    g.clearRect(0, 0, W * 2, CROP_H * 2)
    g.drawImage(scene, 0, CROP_TOP, W, CROP_H, 0, 0, W * 2, CROP_H * 2)
  }, [coin, decor])
  return (
    <canvas
      ref={ref}
      width={W * 2}
      height={CROP_H * 2}
      role="img"
      aria-label={`$${coin.ticker}'s house as it will look in the village`}
      className="block h-auto w-full max-w-[272px] border-[1.5px] border-[#0A0A0A] [image-rendering:pixelated]"
    />
  )
}

function Choices<K extends keyof HouseDecor>(props: {
  part: K
  label: string
  ids: readonly HouseDecor[K][]
  decor: HouseDecor
  onPick: (v: HouseDecor[K]) => void
}) {
  const names = LABELS[props.part] as Record<string, string>
  return (
    <fieldset className="m-0 mt-5 border-0 p-0">
      <legend className="text-sm font-medium text-[#555555]">{props.label}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {props.ids.map((id) => {
          const on = props.decor[props.part] === id
          const paint = props.part === 'roof' && id !== 'auto' ? ROOF_PAINT[id as keyof typeof ROOF_PAINT][0] : null
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => props.onPick(id)}
              className={`${pillButton} ${on ? '!bg-[#0A0A0A] !text-white' : ''}`}
            >
              {paint && <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 align-[-1px]" style={{ background: paint }} />}
              {names[id]}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** On /pet, for a signed-in creator: dress up each coin's house in the village. */
export function HouseEditor({ coins }: { coins: EditorCoin[] }) {
  const [slug, setSlug] = useState(coins[0]?.slug ?? '')
  const [decor, setDecor] = useState<HouseDecor>(PLAIN_DECOR)
  const [saved, setSaved] = useState<HouseDecor>(PLAIN_DECOR)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [traces, setTraces] = useState<Traces | null>(null)
  const coin = coins.find((c) => c.slug === slug) ?? coins[0]

  const coinSlug = coin?.slug
  useEffect(() => {
    if (!coinSlug) return
    let live = true
    fetch(`/api/village/house?slug=${encodeURIComponent(coinSlug)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { decor?: HouseDecor } | null) => {
        if (!live || !b?.decor) return
        setDecor(b.decor)
        setSaved(b.decor)
      })
      .catch(() => {})
    setTraces(null)
    fetch(`/api/village/guest?slug=${encodeURIComponent(coinSlug)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { traces?: Traces } | null) => live && b?.traces && setTraces(b.traces))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [coinSlug])

  if (!coin) return null
  const changed = JSON.stringify(decor) !== JSON.stringify(saved)
  const pick = <K extends keyof HouseDecor>(part: K) => (v: HouseDecor[K]) => {
    setDecor((d) => ({ ...d, [part]: v }))
    setNote(null)
  }

  async function save() {
    setBusy(true)
    try {
      const res = await fetch('/api/village/house', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: coin.slug, decor }),
      })
      const b = (await res.json().catch(() => ({}))) as { decor?: HouseDecor; error?: string }
      if (res.ok && b.decor) {
        setSaved(b.decor)
        setNote(`Saved. $${coin.ticker}’s house looks like this in the village now.`)
      } else {
        setNote(
          b.error === 'signed-out'
            ? 'Signed out. Sign in with your wallet again above.'
            : b.error === 'not-yours'
              ? 'Only the wallet that launched this coin can change its house.'
              : b.error === 'rate-limited'
                ? 'That’s a lot of changes. Try again in a while.'
                : 'Couldn’t save. Try again in a minute.',
        )
      }
    } catch {
      setNote('Couldn’t reach SolBorn. Try again in a minute.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-10 border-t border-[#DADADA] pt-8">
      <p className="text-sm font-medium text-[#555555]">(Its house in the village)</p>
      <p className="mt-2 max-w-[640px] text-lg leading-snug">
        The house grows with the curve. What it looks like is up to you. Everyone who walks down the street sees it.
      </p>
      {coins.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {coins.map((c) => (
            <button
              key={c.slug}
              type="button"
              aria-pressed={c.slug === coin.slug}
              onClick={() => {
                setSlug(c.slug)
                setNote(null)
              }}
              className={`${pillButton} ${c.slug === coin.slug ? '!bg-[#0A0A0A] !text-white' : ''}`}
            >
              ${c.ticker}
            </button>
          ))}
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-start gap-x-10 gap-y-6">
        <div className="flex-[0_0_272px]">
          <Preview coin={coin} decor={decor} />
          {traces && <p className="mt-2 text-sm text-[#555555]">{tracesLine(traces)}</p>}
        </div>
        <div className="min-w-0 flex-[1_1_320px]">
          <Choices part="roof" label="Roof" ids={ROOF_IDS} decor={decor} onPick={pick('roof')} />
          <Choices part="fence" label="Fence" ids={FENCE_IDS} decor={decor} onPick={pick('fence')} />
          <Choices part="garden" label="Garden across the road" ids={GARDEN_IDS} decor={decor} onPick={pick('garden')} />
          <Choices part="extra" label="By the house" ids={EXTRA_IDS} decor={decor} onPick={pick('extra')} />
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" className={outlineButton} disabled={busy || !changed} onClick={() => void save()}>
          {busy ? 'Saving…' : changed ? 'Save the house' : 'Saved'}
        </button>
        <Link href="/village" className="underline underline-offset-4">
          See it in the village
        </Link>
      </div>
      {note && <p className="mt-3 text-sm text-[#555555]">{note}</p>}
    </div>
  )
}
