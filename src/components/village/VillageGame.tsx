'use client'

/**
 * The village: a map of districts, then a street of houses you walk along
 * with your own pet. Arrow keys or WASD to walk, E or Enter to visit, Esc
 * for the map; on a phone, tap where to go or tap a house.
 */

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accentButton, outlineButton, pillButton } from '@/components/kit/styles'
import { fansLine } from '@/lib/pet/state'
import type { PetMood, PetStage } from '@/lib/pet/sprite'
import {
  DISTRICTS,
  HOUSE_BASE,
  ROAD_TOP,
  SCENE_H,
  VIEW_W,
  cameraX,
  districtOf,
  houseTier,
  nearPlot,
  plotCenter,
  plotCount,
  sceneWidth,
  stepBy,
  stepToward,
  streetsOf,
  type DistrictId,
  type Point,
} from '@/lib/village/layout'
import type { VillageCoin } from '@/lib/village/snapshot'
import * as D from './draw'

const SCALE = 2
const SCREEN_W = VIEW_W * SCALE
const SCREEN_H = SCENE_H * SCALE
const sectionLabel = 'text-sm font-medium text-[#555555]'
const LABEL_FONT = '500 11px ui-monospace, Menlo, monospace'

interface Me {
  name: string
  stage: PetStage
  variant: number
  mood: PetMood
}

type View = { kind: 'map' } | { kind: 'street'; district: DistrictId; street: number }

// Where each district sits on the map, in map pixels (the map is drawn at screen size).
const MAP_SPOTS: Record<DistrictId, { x: number; y: number }> = {
  eggs: { x: 112, y: 150 },
  hatchlings: { x: 320, y: 118 },
  growing: { x: 528, y: 150 },
  almost: { x: 200, y: 326 },
  graduates: { x: 444, y: 326 },
}
const MAP_TIER: Record<DistrictId, PetStage> = { eggs: 0, hatchlings: 1, growing: 3, almost: 4, graduates: 5 }

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function VillageGame() {
  const [coins, setCoins] = useState<VillageCoin[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [me, setMe] = useState<Me | null>(null)
  const [view, setView] = useState<View>({ kind: 'map' })
  const [near, setNear] = useState<number | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pos = useRef<Point>({ x: 24, y: 150 })
  const target = useRef<Point | null>(null)
  const visitOnArrive = useRef(false)
  const keys = useRef(new Set<string>())

  useEffect(() => {
    let live = true
    fetch('/api/village', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('village'))))
      .then((body: { coins: VillageCoin[] }) => live && setCoins(body.coins))
      .catch(() => live && setFailed(true))
    fetch('/api/tama', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (live && body?.pet) setMe({ name: body.pet.name, stage: body.pet.stage, variant: body.pet.variant, mood: body.pet.mood })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  const byDistrict = useMemo(() => {
    const out = Object.fromEntries(DISTRICTS.map((d) => [d.id, [] as VillageCoin[]])) as Record<DistrictId, VillageCoin[]>
    for (const c of coins ?? []) out[districtOf(c.stage)].push(c)
    return out
  }, [coins])

  const streets = useMemo(() => (view.kind === 'street' ? streetsOf(byDistrict[view.district]) : []), [view, byDistrict])
  const street = useMemo(() => (view.kind === 'street' ? (streets[view.street] ?? []) : []), [view, streets])
  const plots = plotCount(street.length)
  const width = sceneWidth(plots)
  const nearCoin = near !== null ? (street[near] ?? null) : null

  const enter = useCallback((district: DistrictId, n = 0) => {
    setView({ kind: 'street', district, street: n })
    pos.current = { x: 24, y: 150 }
    target.current = null
    setNear(null)
    setNote(null)
    canvasRef.current?.focus()
  }, [])

  // The game loop: walk, find the nearest house, draw.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !coins) return
    const screen = canvas.getContext('2d')
    if (!screen) return
    const scene = document.createElement('canvas')
    const still = reducedMotion()
    let raf = 0
    let last = performance.now()
    let lastNear: number | null = null

    const drawMap = (t: number) => {
      scene.width = SCREEN_W
      scene.height = SCREEN_H
      const g = scene.getContext('2d')!
      D.grass(g, SCREEN_W, 'growing', 99, SCREEN_H)
      D.flowers(g, SCREEN_W, 5, 70, 10, SCREEN_H - 20)
      D.pond(g, 324, 236, 56, 20, t)
      // Dirt paths between the districts.
      const order: DistrictId[] = ['eggs', 'hatchlings', 'growing', 'graduates', 'almost', 'eggs']
      g.fillStyle = '#d9b67c'
      for (let k = 0; k < order.length - 1; k++) {
        const a = MAP_SPOTS[order[k]]
        const b = MAP_SPOTS[order[k + 1]]
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2)
        for (let s = 0; s <= steps; s++) g.fillRect(Math.round(a.x + ((b.x - a.x) * s) / steps) - 7, Math.round(a.y + 40 + ((b.y - a.y) * s) / steps) - 7, 14, 14)
      }
      for (const d of DISTRICTS) {
        const s = MAP_SPOTS[d.id]
        g.fillStyle = 'rgba(255,255,255,.12)'
        g.beginPath()
        g.ellipse(s.x, s.y + 20, 84, 52, 0, 0, Math.PI * 2)
        g.fill()
        g.save()
        g.translate(s.x - plotCenter(0), s.y - HOUSE_BASE + 30)
        D.house(g, 0, { tier: houseTier(MAP_TIER[d.id]), variant: 1, beta: false, house: false }, t)
        g.restore()
      }
      for (const [x, y, r] of [[30, 40, 14], [64, 30, 11], [210, 34, 12], [430, 30, 13], [610, 50, 15], [580, 30, 10], [26, 380, 13], [60, 400, 10], [612, 384, 14], [580, 404, 11], [322, 402, 10], [330, 330, 9]] as const) D.tree(g, x, y, r)
      screen.imageSmoothingEnabled = false
      screen.drawImage(scene, 0, 0)
      screen.font = LABEL_FONT
      screen.textAlign = 'center'
      screen.textBaseline = 'middle'
      for (const d of DISTRICTS) {
        const s = MAP_SPOTS[d.id]
        const n = byDistrict[d.id].length
        const label = `${d.name} · ${n}`
        const w = screen.measureText(label).width + 20
        screen.fillStyle = '#6e4224'
        screen.fillRect(s.x - w / 2, s.y + 58, w, 24)
        screen.fillStyle = '#f4e6c8'
        screen.fillRect(s.x - w / 2 + 2, s.y + 60, w - 4, 20)
        screen.fillStyle = '#3a2414'
        screen.fillText(label, s.x, s.y + 70)
      }
    }

    const drawStreet = (t: number) => {
      if (view.kind !== 'street') return
      scene.width = width
      scene.height = SCENE_H
      const g = scene.getContext('2d')!
      const seed = D.seedOf(`${view.district}:${view.street}`)
      D.grass(g, width, view.district, seed)
      D.road(g, width, seed, view.district === 'graduates')
      D.decor(g, width, view.district, seed, t)
      for (let i = 0; i < plots; i++) {
        const c = street[i]
        if (c) D.house(g, i, { tier: houseTier(c.stage), variant: c.variant, beta: c.beta, house: c.house }, t)
        else D.emptyPlot(g, i)
        D.signpost(g, i, !c)
      }
      const frame = (still ? 0 : t % 2) as 0 | 1
      street.forEach((c, i) =>
        D.pet(g, { stage: c.stage, mood: c.stage === 0 ? 'calm' : 'happy', variant: c.variant, beta: c.beta }, plotCenter(i) + 22, ROAD_TOP + 18, frame),
      )
      if (lastNear !== null) {
        const h = street[lastNear] ? D.TIER_HEIGHT[houseTier(street[lastNear].stage)] : 30
        D.bubble(g, plotCenter(lastNear) - 6, HOUSE_BASE - h - 18 - (frame ? 1 : 0))
      }
      const p = pos.current
      const look = me ? { stage: me.stage, mood: me.mood, variant: me.variant, beta: false } : { stage: 1 as const, mood: 'happy' as const, variant: 3, beta: false }
      D.youMarker(g, p.x, D.pet(g, look, p.x, p.y, frame) - 8)

      const cam = cameraX(p.x, width)
      screen.imageSmoothingEnabled = false
      screen.drawImage(scene, cam, 0, VIEW_W, SCENE_H, 0, 0, SCREEN_W, SCREEN_H)
      screen.font = LABEL_FONT
      screen.textAlign = 'center'
      screen.textBaseline = 'middle'
      screen.fillStyle = '#3a2414'
      for (let i = 0; i < plots; i++) {
        const r = D.signRect(i, !street[i])
        screen.fillText(street[i] ? `$${street[i].ticker}` : 'Your coin', (r.x + r.w / 2 - cam) * SCALE, (r.y + 5) * SCALE)
      }
      const d = DISTRICTS.find((x) => x.id === view.district)!
      const title = streets.length > 1 ? `${d.name} · street ${view.street + 1} of ${streets.length}` : d.name
      screen.textAlign = 'left'
      screen.font = '500 12px ui-monospace, Menlo, monospace'
      const tw = screen.measureText(title).width + 24
      screen.fillStyle = 'rgba(43,29,20,.88)'
      screen.fillRect(12, 12, tw, 28)
      screen.fillStyle = '#f4e6c8'
      screen.fillText(title, 24, 27)
    }

    const tick = (now: number) => {
      const dt = Math.min(50, now - last)
      last = now
      const t = Math.floor(now / 550)
      if (view.kind === 'street') {
        const k = keys.current
        const dx = (k.has('ArrowRight') || k.has('d') ? 1 : 0) - (k.has('ArrowLeft') || k.has('a') ? 1 : 0)
        const dy = (k.has('ArrowDown') || k.has('s') ? 1 : 0) - (k.has('ArrowUp') || k.has('w') ? 1 : 0)
        if (dx || dy) {
          target.current = null
          pos.current = stepBy(pos.current, dx, dy, dt, width)
        } else if (target.current) {
          pos.current = stepToward(pos.current, target.current, dt, width)
          if (pos.current.x === target.current.x && pos.current.y === target.current.y) target.current = null
        }
        const n = nearPlot(pos.current, plots)
        if (n !== lastNear) {
          lastNear = n
          setNear(n)
          setNote(null)
        }
        if (visitOnArrive.current && !target.current) visitOnArrive.current = false
        drawStreet(t)
      } else {
        drawMap(t)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [coins, view, width, plots, street, streets.length, byDistrict, me])

  function toScene(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * SCREEN_W, y: ((e.clientY - r.top) / r.height) * SCREEN_H }
  }

  function onPointer(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = toScene(e)
    if (view.kind === 'map') {
      for (const d of DISTRICTS) {
        const m = MAP_SPOTS[d.id]
        if (((s.x - m.x) / 90) ** 2 + ((s.y - m.y - 20) / 70) ** 2 <= 1) return enter(d.id)
      }
      return
    }
    const cam = cameraX(pos.current.x, width)
    const x = s.x / SCALE + cam
    const y = s.y / SCALE
    const hit = D.houseHit(x, y, plots)
    target.current = hit !== null ? { x: plotCenter(hit), y: ROAD_TOP + 16 } : { x, y }
    visitOnArrive.current = hit !== null
  }

  function onKey(e: React.KeyboardEvent<HTMLCanvasElement>, down: boolean) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(k)) e.preventDefault()
    if (!down) {
      keys.current.delete(k)
      return
    }
    if (k === 'Escape') return setView({ kind: 'map' })
    if ((k === 'e' || k === 'Enter') && nearCoin) {
      e.preventDefault()
      void petIt(nearCoin)
      return
    }
    keys.current.add(k)
  }

  async function petIt(c: VillageCoin) {
    if (busy) return
    setBusy(true)
    try {
      const res = await fetch(`/api/pet/${c.slug}`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (res.status === 429) setNote('It’s had a lot of pats this hour. Try again later.')
      else if (!res.ok) setNote('It didn’t notice. Try again.')
      else setNote(`You petted $${c.ticker}. ${fansLine(body.fans ?? 0, body.rank ?? null, c.ticker)}`)
    } catch {
      setNote('Couldn’t reach the village. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (failed) return <p className="pb-20 pt-16 text-lg">The village is closed right now. Try again later.</p>

  const district = view.kind === 'street' ? DISTRICTS.find((d) => d.id === view.district)! : null

  return (
    <>
      <section className="pb-10 pt-[clamp(48px,7vw,96px)]">
        <p className="mb-3 text-sm text-[#555555]">(Village)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          {district ? district.name : 'The village'}
        </h1>
        <p className="mt-6 max-w-[640px] text-lg leading-snug text-[#3A3A3A]">
          {district
            ? `${district.rule}. Walk with the arrow keys or WASD, or tap where to go. Stand by a house and press E to pet its pet.`
            : 'Every coin launched here has a house. Coins move to the next district on their own as their curve sells. Pick a district to walk in.'}
        </p>
      </section>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {view.kind === 'street' && (
          <button type="button" className={pillButton} onClick={() => setView({ kind: 'map' })}>
            Map
          </button>
        )}
        {view.kind === 'street' &&
          streets.length > 1 &&
          streets.map((_, n) => (
            <button
              key={n}
              type="button"
              aria-pressed={view.street === n}
              className={pillButton + (view.street === n ? ' !bg-[#0A0A0A] !text-white' : '')}
              onClick={() => enter(view.district, n)}
            >
              Street {n + 1}
            </button>
          ))}
      </div>

      <canvas
        ref={canvasRef}
        width={SCREEN_W}
        height={SCREEN_H}
        tabIndex={0}
        role="img"
        aria-label={
          district
            ? `${district.name} street with ${street.length} ${street.length === 1 ? 'house' : 'houses'}`
            : 'Map of the village districts'
        }
        onPointerDown={onPointer}
        onKeyDown={(e) => onKey(e, true)}
        onKeyUp={(e) => onKey(e, false)}
        onBlur={() => keys.current.clear()}
        className="block w-full max-w-[960px] cursor-pointer touch-none border-[1.5px] border-[#0A0A0A] [image-rendering:pixelated] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1F4BFF]"
        style={{ aspectRatio: `${SCREEN_W} / ${SCREEN_H}` }}
      />
      {!coins && <p className="mt-4 text-sm text-[#555555]">Walking into the village…</p>}

      <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-16 pt-10 mt-10">
        <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>{view.kind === 'map' ? '(Districts)' : '(House)'}</h2>
        <div className="min-w-0 flex-[999_1_560px]" aria-live="polite">
          {view.kind === 'map' ? (
            <ul className="m-0 list-none p-0">
              {DISTRICTS.map((d) => (
                <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-4">
                  <button type="button" className="text-left text-[clamp(22px,2.4vw,30px)] font-black tracking-[-0.02em] hover:text-[#1F4BFF]" onClick={() => enter(d.id)}>
                    {d.name}
                  </button>
                  <span className="text-[#555555]">
                    {d.rule} · {byDistrict[d.id].length} {byDistrict[d.id].length === 1 ? 'coin' : 'coins'}
                  </span>
                </li>
              ))}
            </ul>
          ) : near === null ? (
            <p className="text-lg text-[#555555]">Walk up to a house to visit it.</p>
          ) : nearCoin ? (
            <>
              <p className="text-[clamp(28px,3vw,40px)] font-black tracking-[-0.02em]">${nearCoin.ticker}</p>
              <p className="mt-1 text-lg text-[#3A3A3A]">{nearCoin.stageText}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button type="button" className={accentButton} disabled={busy} onClick={() => void petIt(nearCoin)}>
                  Pet
                </button>
                <a className={outlineButton} href={`https://${nearCoin.slug}.solborn.xyz`}>
                  Coin page
                </a>
              </div>
              <p className="mt-3 text-sm text-[#555555]">{note ?? 'Each pet counts toward today’s Most loved board. Press E to pet.'}</p>
            </>
          ) : (
            <>
              <p className="text-lg leading-snug">This plot is free. Launch a coin and its house goes up here.</p>
              <div className="mt-5">
                <Link className={outlineButton} href="/#kit">
                  Launch a coin
                </Link>
              </div>
            </>
          )}
          {view.kind === 'street' && street.length > 0 && (
            <div className="mt-8 flex flex-wrap gap-2" aria-label="Houses on this street">
              {street.map((c, i) => (
                <button
                  key={c.slug}
                  type="button"
                  className={pillButton}
                  onClick={() => {
                    target.current = { x: plotCenter(i), y: ROAD_TOP + 16 }
                    canvasRef.current?.focus()
                  }}
                >
                  Walk to ${c.ticker}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  )
}
