'use client'

/**
 * The village: a map of districts, then a street of houses you walk along
 * with your own pet. Arrow keys or WASD to walk, E or Enter to visit, Esc
 * for the map; on a phone, tap where to go or tap a house.
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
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
import {
  HATS,
  ITEMS,
  REQUEST_GAME_SCORE,
  asksToday,
  lostItem,
  lostNear,
  requestKind,
  requestText,
  type ItemId,
  type RequestKind,
  type VillagePlayer,
} from '@/lib/village/requests'
import { dayOf } from '@/lib/pet/state'
import { FLOWERS_DRAWN, NO_TRACES, flowerColor, tracesLine, type Traces } from '@/lib/village/traces'
import { warmLine } from '@/lib/village/warm'
import { PARTY_ACORNS, partyGuests, partyLine, partyPost } from '@/lib/village/graduation'
import { isHolidays } from '@/lib/holidays'
import { NO_WAVES, neighbourSpots, wavesLine, type Neighbour, type Waves } from '@/lib/village/neighbours'
import type { BearBrief } from '@/lib/village/bear'
import { CandleGame } from '@/components/pet/CandleGame'
import * as D from './draw'
import { bear as drawBear } from './draw-bear'

const SCALE = 2
const SCREEN_W = VIEW_W * SCALE
const SCREEN_H = SCENE_H * SCALE
const sectionLabel = 'text-sm font-medium text-muted'
const LABEL_FONT = '500 11px ui-monospace, Menlo, monospace'

interface Me {
  name: string
  stage: PetStage
  variant: number
  mood: PetMood
}

type VillageMe = VillagePlayer & { cap: number }

interface Ask {
  kind: RequestKind
  item: ItemId
  near: string | null
}

const ERRORS: Record<string, string> = {
  'no-snacks': 'You have no snacks. Earn some on /pet, in the race or by petting coins.',
  'low-score': `Not quite. Catch ${REQUEST_GAME_SCORE} to make it happy.`,
  done: 'Already done today.',
  'carrying-other': 'You’re already carrying something. Bring that back first.',
  'too-few-acorns': 'Not enough acorns yet.',
  'rate-limited': 'Slow down a little. Try again in a minute.',
  busy: 'One thing at a time.',
  'no-pet': 'Open /pet once to hatch your own pet first.',
  'no-pet-flower': 'Open /pet once to hatch your own pet, then you can leave flowers.',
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
/** The weekly bear's feet, between the districts. */
const BEAR_AT = { x: 324, y: 302 }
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
  const [vme, setVme] = useState<VillageMe | null>(null)
  const [day, setDay] = useState(() => dayOf(Date.now()))
  const [snacks, setSnacks] = useState<number | null>(null)
  const [playing, setPlaying] = useState<VillageCoin | null>(null)
  const [shopNote, setShopNote] = useState<string | null>(null)
  const [traces, setTraces] = useState<Record<string, Traces>>({})
  const [capFrom, setCapFrom] = useState<string | null>(null)
  const [flowered, setFlowered] = useState<Set<string>>(() => new Set())
  const [neighbours, setNeighbours] = useState<Neighbour[]>([])
  const [bear, setBear] = useState<BearBrief | null>(null)
  const router = useRouter()
  const [waves, setWaves] = useState<Waves>(NO_WAVES)
  const [waved, setWaved] = useState<Set<string>>(() => new Set())
  const [waveNote, setWaveNote] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pos = useRef<Point>({ x: 24, y: 150 })
  const target = useRef<Point | null>(null)
  const visitOnArrive = useRef(false)
  const keys = useRef(new Set<string>())
  const pickingUp = useRef(false)
  const visited = useRef(new Set<string>())
  // When each neighbour was last waved at (ms), for the hop and the heart.
  const wavedAt = useRef(new Map<string, number>())
  const tracesRef = useRef(traces)
  useEffect(() => {
    tracesRef.current = traces
  }, [traces])

  useEffect(() => {
    let live = true
    fetch('/api/village', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('village'))))
      .then((body: { coins: VillageCoin[]; traces?: Record<string, Traces>; neighbours?: Neighbour[]; bear?: BearBrief | null }) => {
        if (!live) return
        setCoins(body.coins)
        setNeighbours(body.neighbours ?? [])
        setTraces(body.traces ?? {})
        setBear(body.bear ?? null)
      })
      .catch(() => live && setFailed(true))
    fetch('/api/tama', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!live || !body?.pet) return
        setMe({ name: body.pet.name, stage: body.pet.stage, variant: body.pet.variant, mood: body.pet.mood })
        setSnacks(body.pet.snacks)
        // The pet cookie exists now, so the village knows who this is.
        return fetch('/api/village/me', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((v) => {
            if (live && v?.me) {
              setVme(v.me)
              setDay(v.day)
              setWaves(v.waves ?? NO_WAVES)
            }
          })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  // Others come and go while you walk around.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return
      fetch('/api/village', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => {
          if (!body) return
          setNeighbours(body.neighbours ?? [])
          setTraces(body.traces ?? {})
          setBear(body.bear ?? null)
        })
        .catch(() => {})
    }, 60_000)
    return () => clearInterval(t)
  }, [])

  // Flowers this browser left today, so the button can say so.
  const flowerKey = `village:flowers:${day}`
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(flowerKey) ?? '[]')
      setFlowered(new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : []))
    } catch {
      setFlowered(new Set())
    }
  }, [flowerKey])

  const party = useMemo(() => (coins ?? []).filter((c) => c.party), [coins])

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

  // Today's request for every hatched coin. The same for every player.
  const asks = useMemo(() => {
    const hatched = (coins ?? []).filter((c) => asksToday(c.stage)).map((c) => c.slug)
    const out = new Map<string, Ask>()
    for (const slug of hatched) out.set(slug, { kind: requestKind(slug, day), item: lostItem(slug, day), near: lostNear(slug, day, hatched) })
    return out
  }, [coins, day])
  const tickerOf = useCallback((slug: string | null) => (coins ?? []).find((c) => c.slug === slug)?.ticker ?? null, [coins])

  // Lost items lying on this street.
  const items = useMemo(() => {
    const out: { slug: string; item: ItemId; x: number; y: number }[] = []
    if (view.kind !== 'street' || !vme) return out
    for (const [slug, a] of asks) {
      if (a.kind !== 'find' || vme.done.includes(slug) || vme.carry === slug) continue
      const j = a.near ? street.findIndex((c) => c.slug === a.near) : street.findIndex((c) => c.slug === slug)
      if (j < 0) continue
      out.push(a.near ? { slug, item: a.item, x: plotCenter(j) - 30, y: ROAD_TOP + 22 } : { slug, item: a.item, x: width - 22, y: 178 })
    }
    return out
  }, [asks, vme, view, street, width])
  const spots = useMemo(() => {
    const partying = new Set(street.filter((c) => c.party).map((c) => c.slug))
    // A party's guests take the roadside, so neighbours stand further down there.
    return neighbourSpots(neighbours, street.map((c) => c.slug)).map((s) => (partying.has(s.n.slug) ? { ...s, y: s.y + 18 } : s))
  }, [neighbours, street])
  const here = useMemo(() => neighbours.filter((n) => street.some((c) => c.slug === n.slug)), [neighbours, street])
  const spotsRef = useRef(spots)
  useEffect(() => {
    spotsRef.current = spots
  }, [spots])
  const itemsRef = useRef(items)
  const vmeRef = useRef(vme)
  useEffect(() => {
    itemsRef.current = items
    vmeRef.current = vme
  }, [items, vme])

  const enter = useCallback((district: DistrictId, n = 0) => {
    setView({ kind: 'street', district, street: n })
    pos.current = { x: 24, y: 150 }
    target.current = null
    setNear(null)
    setNote(null)
    setWaveNote(null)
    canvasRef.current?.focus()
  }, [])

  // The game loop: walk, find the nearest house, draw.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !coins) return
    const screen = canvas.getContext('2d')
    if (!screen) return
    const scene = document.createElement('canvas')
    const acornIcon = document.createElement('canvas')
    acornIcon.width = 10
    acornIcon.height = 9
    D.acorn(acornIcon.getContext('2d')!, 5, 7)
    const still = reducedMotion()
    const festive = isHolidays(Date.now())
    D.setWinter(festive)
    // Milliseconds for the snow; it stays put when motion is reduced.
    let clock = 0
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
      g.fillStyle = D.pathColor()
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
        if (festive) D.lights(g, 0, houseTier(MAP_TIER[d.id]), t, 3)
        g.restore()
      }
      for (const [x, y, r] of [[30, 40, 14], [64, 30, 11], [210, 34, 12], [430, 30, 13], [610, 50, 15], [580, 30, 10], [26, 380, 13], [60, 400, 10], [612, 384, 14], [580, 404, 11], [322, 402, 10]] as const) D.tree(g, x, y, r)
      if (bear) drawBear(g, bear.down ? 'asleep' : !still && clock % 6500 < 1100 ? 'roar' : 'stand', BEAR_AT.x, BEAR_AT.y, (still ? 0 : t % 2) as 0 | 1)
      else D.tree(g, 330, 330, 9)
      screen.imageSmoothingEnabled = false
      screen.drawImage(scene, 0, 0)
      if (party.length > 0) D.fireworks(screen, MAP_SPOTS.graduates.x, MAP_SPOTS.graduates.y + 40, still ? 500 : clock, 1.5)
      if (festive) D.snow(screen, SCREEN_W, SCREEN_H, clock, 3)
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
      if (bear) {
        const y = BEAR_AT.y + 8
        screen.fillStyle = '#6e4224'
        screen.fillRect(BEAR_AT.x - 52, y, 104, 30)
        screen.fillStyle = '#f4e6c8'
        screen.fillRect(BEAR_AT.x - 50, y + 2, 100, 26)
        screen.fillStyle = '#3a2414'
        screen.fillText(bear.down ? 'Bear beaten' : `${bear.left}/${bear.hp}`, BEAR_AT.x, y + (bear.down ? 15 : 11))
        if (!bear.down) {
          screen.fillRect(BEAR_AT.x - 44, y + 19, 88, 6)
          screen.fillStyle = '#e2453a'
          screen.fillRect(BEAR_AT.x - 43, y + 20, Math.round((86 * bear.left) / bear.hp), 4)
        }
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
        if (c) D.house(g, i, { tier: houseTier(c.stage), variant: c.variant, beta: c.beta, house: c.house, decor: c.decor }, t)
        else D.emptyPlot(g, i)
        D.signpost(g, i, !c)
      }
      street.forEach((c, i) => c.decor && D.yard(g, i, c.decor, t, houseTier(c.stage)))
      street.forEach((c, i) => (c.warm || c.party) && D.bunting(g, i, D.TIER_HEIGHT[houseTier(c.stage)], t))
      if (festive) street.forEach((c, i) => D.lights(g, i, houseTier(c.stage), t))
      street.forEach((c, i) => {
        const n = Math.min(tracesRef.current[c.slug]?.flowers ?? 0, FLOWERS_DRAWN)
        if (n > 0) D.guestFlowers(g, i, Array.from({ length: n }, (_, k) => flowerColor(c.slug, k, D.GUEST_FLOWERS)))
      })
      const frame = (still ? 0 : t % 2) as 0 | 1
      street.forEach((c, i) =>
        D.pet(g, { stage: c.stage, mood: c.stage === 0 ? 'calm' : 'happy', variant: c.variant, beta: c.beta }, plotCenter(i) + 22, ROAD_TOP + 18, frame),
      )
      // The neighbours come to a party and stand along the road in front of it, hopping.
      street.forEach((c, i) => {
        if (!c.party) return
        const guests = partyGuests(coins, c.slug)
        const row = (guests.length - 1) * 24
        const from = Math.min(Math.max(18, plotCenter(i) - row / 2), width - 18 - row)
        guests.forEach((n, k) => {
          const x = from + k * 24
          const y = 164 + (k % 2) * 6
          const hop = still || (t + k) % 2 ? 0 : 2
          D.pet(g, { stage: n.stage, mood: n.stage === 0 ? 'calm' : 'happy', variant: n.variant, beta: n.beta }, x, y - hop, ((t + k) % 2) as 0 | 1)
        })
      })
      const mine = vmeRef.current
      street.forEach((c, i) => {
        if (!asks.has(c.slug) || mine?.done.includes(c.slug)) return
        const h = D.TIER_HEIGHT[houseTier(c.stage)]
        D.bubble(g, plotCenter(i) - 6, HOUSE_BASE - h - 18 - (frame && i === lastNear ? 1 : 0))
      })
      for (const it of itemsRef.current) D.art(g, D.ITEM_ART[it.item], it.x, it.y + (frame ? 0 : -1))
      for (const { n, x, y } of spotsRef.current) {
        const since = performance.now() - (wavedAt.current.get(n.id) ?? -1e9)
        const cheering = since < 1600
        const hop = !still && cheering && Math.floor(since / 200) % 2 === 0 ? 3 : 0
        const top = D.pet(g, { stage: n.stage, mood: 'happy', variant: n.variant, beta: false }, x, y - hop, frame)
        const worn = n.hat ? D.HAT_ART[n.hat] : null
        if (worn) D.art(g, worn, x, top + 2)
        if (cheering) D.art(g, D.WAVE_HEART, x, top - (worn ? worn.rows.length : 0) - 4 - (still ? 0 : Math.floor(since / 160)))
      }
      const p = pos.current
      const look = me ? { stage: me.stage, mood: me.mood, variant: me.variant, beta: false } : { stage: 1 as const, mood: 'happy' as const, variant: 3, beta: false }
      const top = D.pet(g, look, p.x, p.y, frame)
      const hat = mine?.hat ? D.HAT_ART[mine.hat] : null
      if (hat) D.art(g, hat, p.x, top + 2)
      D.youMarker(g, p.x, top - (hat ? hat.rows.length + 3 : 0) - 8)
      const ogTag = mine?.hat === 'og' && mine.og ? `OG #${mine.og}` : null
      const carrying = mine?.carry ? asks.get(mine.carry) : null
      if (carrying) D.art(g, D.ITEM_ART[carrying.item], p.x + 12, p.y - 6)
      const cam = cameraX(p.x, width)
      screen.imageSmoothingEnabled = false
      screen.drawImage(scene, cam, 0, VIEW_W, SCENE_H, 0, 0, SCREEN_W, SCREEN_H)
      if (festive) D.snow(screen, SCREEN_W, SCREEN_H, clock, 3)
      street.forEach((c, i) => c.party && D.fireworks(screen, (plotCenter(i) - cam) * SCALE, HOUSE_BASE * SCALE, still ? 500 : clock, SCALE))
      if (street.some((c) => c.party)) D.confetti(screen, SCREEN_W, SCREEN_H, clock)
      screen.font = LABEL_FONT
      screen.textAlign = 'center'
      screen.textBaseline = 'middle'
      screen.fillStyle = '#3a2414'
      for (let i = 0; i < plots; i++) {
        const r = D.signRect(i, !street[i])
        screen.fillText(street[i] ? `$${street[i].ticker}` : 'Your coin', (r.x + r.w / 2 - cam) * SCALE, (r.y + 5) * SCALE)
      }
      const tag = (text: string, at: Point, color: string) => {
        const w = screen.measureText(text).width + 12
        const x = Math.round((at.x - cam) * SCALE)
        const y = Math.round((at.y + 5) * SCALE)
        screen.fillStyle = '#2b1d14'
        screen.fillRect(x - w / 2, y - 8, w, 16)
        screen.fillStyle = color
        screen.fillText(text, x, y + 1)
      }
      // A neighbour's name shows when you stand next to it, its OG number always.
      let closest: { n: Neighbour; x: number; y: number } | null = null
      for (const s of spotsRef.current) {
        if (s.n.og) tag(`OG #${s.n.og}`, s, '#ffc83d')
        const far = Math.hypot(s.x - p.x, s.y - p.y)
        if (far < 34 && (!closest || far < Math.hypot(closest.x - p.x, closest.y - p.y))) closest = s
      }
      if (closest) tag(closest.n.name, { x: closest.x, y: closest.y + 9 }, '#f4e6c8')
      if (ogTag) tag(ogTag, p, '#ffc83d')
      const d = DISTRICTS.find((x) => x.id === view.district)!
      const title = streets.length > 1 ? `${d.name} · street ${view.street + 1} of ${streets.length}` : d.name
      screen.textAlign = 'left'
      screen.font = '500 12px ui-monospace, Menlo, monospace'
      const tw = screen.measureText(title).width + 24
      screen.fillStyle = 'rgba(43,29,20,.88)'
      screen.fillRect(12, 12, tw, 28)
      screen.fillStyle = '#f4e6c8'
      screen.fillText(title, 24, 27)
      if (mine) {
        screen.fillStyle = 'rgba(43,29,20,.88)'
        screen.fillRect(SCREEN_W - 104, 12, 92, 28)
        screen.fillStyle = '#f4e6c8'
        screen.fillText(String(mine.acorns), SCREEN_W - 66, 27)
        screen.drawImage(acornIcon, 0, 0, 10, 9, SCREEN_W - 96, 14, 20, 18)
      }
    }

    const tick = (now: number) => {
      const dt = Math.min(50, now - last)
      last = now
      if (!still) clock = now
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
          const c = n !== null ? street[n] : undefined
          if (c && !visited.current.has(c.slug)) {
            visited.current.add(c.slug)
            void guest('visit', c.slug, c.ticker)
          }
        }
        if (visitOnArrive.current && !target.current) visitOnArrive.current = false
        // Walk over a lost item to pick it up.
        const hit = itemsRef.current.find((it) => Math.hypot(it.x - pos.current.x, it.y - pos.current.y) < 12)
        if (hit && !pickingUp.current) {
          pickingUp.current = true
          void act({ action: 'pickup', slug: hit.slug }, `You picked up $${tickerOf(hit.slug)}’s ${ITEMS[hit.item]}. Bring it back.`).finally(() => {
            pickingUp.current = false
          })
        }
        drawStreet(t)
      } else {
        drawMap(t)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [coins, view, width, plots, street, streets.length, byDistrict, me, asks, tickerOf, party, bear])

  function goToParty(c: VillageCoin) {
    const all = streetsOf(byDistrict[districtOf(c.stage)])
    const n = Math.max(0, all.findIndex((s) => s.includes(c)))
    enter(districtOf(c.stage), n)
    target.current = { x: plotCenter(all[n].indexOf(c)), y: ROAD_TOP + 16 }
  }

  function toScene(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * SCREEN_W, y: ((e.clientY - r.top) / r.height) * SCREEN_H }
  }

  function onPointer(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = toScene(e)
    if (view.kind === 'map') {
      if (bear && Math.abs(s.x - BEAR_AT.x) < 52 && s.y > BEAR_AT.y - 64 && s.y < BEAR_AT.y + 40) return router.push('/village/bear')
      for (const d of DISTRICTS) {
        const m = MAP_SPOTS[d.id]
        if (((s.x - m.x) / 90) ** 2 + ((s.y - m.y - 20) / 70) ** 2 <= 1) return enter(d.id)
      }
      return
    }
    const cam = cameraX(pos.current.x, width)
    const x = s.x / SCALE + cam
    const y = s.y / SCALE
    const other = spots.find((o) => Math.abs(o.x - x) < 8 && y < o.y + 4 && y > o.y - 24)
    if (other) {
      void wave(other.n)
      return
    }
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

  /** One change to the player's village state. Returns true when it went through. */
  async function act(body: Record<string, unknown>, ok: string | ((earned: number) => string), set = setNote): Promise<boolean> {
    try {
      const res = await fetch('/api/village/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const r = await res.json().catch(() => ({}))
      if (!res.ok) {
        set(ERRORS[r.error] ?? 'Something went wrong. Try again.')
        return false
      }
      setVme(r.me)
      if (typeof r.day === 'number') setDay(r.day)
      set(typeof ok === 'string' ? ok : ok(r.earned ?? 0))
      return true
    } catch {
      set('Couldn’t reach the village. Try again.')
      return false
    }
  }

  const thanks = (ticker: string) => (earned: number) =>
    earned > 0 ? `$${ticker} is happy. +${earned} acorns.` : `$${ticker} is happy. That’s all the acorns for today, come back tomorrow.`

  async function feed(c: VillageCoin) {
    setBusy(true)
    if (await act({ action: 'feed', slug: c.slug }, thanks(c.ticker))) setSnacks((n) => (n === null ? n : Math.max(0, n - 1)))
    setBusy(false)
  }

  async function giveBack(c: VillageCoin) {
    setBusy(true)
    await act({ action: 'return', slug: c.slug }, thanks(c.ticker))
    setBusy(false)
  }

  /** Tell the village you came by, or left a flower. */
  async function guest(action: 'visit' | 'flower', slug: string, ticker: string): Promise<{ ok: boolean; error?: string; added?: boolean }> {
    try {
      const res = await fetch('/api/village/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slug }),
      })
      const r = await res.json().catch(() => ({}))
      if (r.traces) setTraces((all) => ({ ...all, [slug]: r.traces }))
      if (r.me) setVme(r.me)
      if (r.party) setCapFrom(slug)
      if (r.warm) setNote(`Welcome to the house-warming at $${ticker}. +${r.warm} acorn, on top of today’s.`)
      return { ok: res.ok, error: r.error, added: r.added }
    } catch {
      return { ok: false }
    }
  }

  /** Wave at another player's pet. They see it on their next visit. */
  async function wave(n: Neighbour) {
    wavedAt.current.set(n.id, performance.now())
    if (waved.has(n.id)) return
    try {
      const res = await fetch('/api/village/wave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: n.id }),
      })
      const r = await res.json().catch(() => ({}))
      if (!res.ok) {
        setWaveNote(r.error === 'not-here' ? `${n.name} just left.` : (ERRORS[r.error] ?? 'Couldn’t reach the village. Try again.'))
        return
      }
      setWaved((all) => new Set(all).add(n.id))
      setWaveNote(r.added ? `You waved at ${n.name}. They’ll see it next time they come by.` : `You already waved at ${n.name} today.`)
    } catch {
      setWaveNote('Couldn’t reach the village. Try again.')
    }
  }

  async function leaveFlower(c: VillageCoin) {
    if (busy) return
    setBusy(true)
    const r = await guest('flower', c.slug, c.ticker)
    setBusy(false)
    if (!r.ok) {
      setNote(r.error === 'no-pet' ? ERRORS['no-pet-flower'] : r.error === 'rate-limited' ? ERRORS['rate-limited'] : 'Couldn’t reach the village. Try again.')
      return
    }
    const next = new Set(flowered).add(c.slug)
    setFlowered(next)
    try {
      localStorage.setItem(flowerKey, JSON.stringify([...next]))
    } catch {}
    setNote(r.added ? `You left a flower at $${c.ticker}’s door.` : `You already left $${c.ticker} a flower today.`)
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
        <p className="mb-3 text-sm text-muted">(Village)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          {district ? district.name : 'The village'}
        </h1>
        <p className="mt-6 max-w-[640px] text-lg leading-snug text-soft">
          {district ? (
            <>
              {district.rule}.{' '}
              <span className="pointer-coarse:hidden">
                Walk with the arrow keys or WASD, or click where to go. Stand by a house and press E to pet its pet.
              </span>
              <span className="hidden pointer-coarse:inline">
                Tap where to go, or tap a house to walk to it. Its pet and buttons show up below the street.
              </span>
            </>
          ) : (
            'Every coin on SolBorn has a house. Coins move to the next district on their own as their curve sells. Pick a district to walk in.'
          )}
        </p>
      </section>

      {wavesLine(waves) && <p className="mb-4 text-lg font-bold">{wavesLine(waves)}</p>}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {view.kind === 'map' &&
          party.slice(0, 3).map((c) => (
            <button key={c.slug} type="button" className={pillButton + ' !bg-ink !text-page'} onClick={() => goToParty(c)}>
              ${c.ticker} graduated. Go to the party
            </button>
          ))}
        {view.kind === 'map' && bear && (
          <Link href="/village/bear" className={pillButton + ' no-underline'}>
            {bear.down ? `Bear ${bear.n} is beaten` : `Fight the bear · ${bear.left} health left`}
          </Link>
        )}
        {view.kind === 'map' && (
          <Link href="/run" className={pillButton + ' !bg-accent !text-white no-underline'}>
            Run a chart
          </Link>
        )}
        {view.kind === 'map' && (
          <Link href="/village/news" className={pillButton + ' no-underline'}>
            Today&apos;s Village Post
          </Link>
        )}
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
              className={pillButton + (view.street === n ? ' !bg-ink !text-page' : '')}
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
            : `Map of the village districts${bear ? (bear.down ? ', with a beaten bear asleep in the middle' : ', with a bear in the middle') : ''}`
        }
        onPointerDown={onPointer}
        onKeyDown={(e) => onKey(e, true)}
        onKeyUp={(e) => onKey(e, false)}
        onBlur={() => keys.current.clear()}
        className="block w-full max-w-[960px] cursor-pointer touch-none border-[1.5px] border-ink [image-rendering:pixelated] focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-ink"
        style={{ aspectRatio: `${SCREEN_W} / ${SCREEN_H}` }}
      />
      {!coins && <p className="mt-4 text-sm text-muted">Walking into the village…</p>}

      <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-ink pb-16 pt-10 mt-10">
        <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>{view.kind === 'map' ? '(Districts)' : '(House)'}</h2>
        <div className="min-w-0 flex-[999_1_560px]" aria-live="polite">
          {view.kind === 'map' ? (
            <ul className="m-0 list-none p-0">
              {DISTRICTS.map((d) => (
                <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-line py-4">
                  <button type="button" className="text-left text-[clamp(22px,2.4vw,30px)] font-black tracking-[-0.02em] hover:text-accent-ink" onClick={() => enter(d.id)}>
                    {d.name}
                  </button>
                  <span className="text-muted">
                    {d.rule} · {byDistrict[d.id].length} {byDistrict[d.id].length === 1 ? 'coin' : 'coins'}
                  </span>
                </li>
              ))}
            </ul>
          ) : near === null ? (
            <p className="text-lg text-muted">Walk up to a house to visit it.</p>
          ) : nearCoin ? (
            <>
              <p className="text-[clamp(28px,3vw,40px)] font-black tracking-[-0.02em]">${nearCoin.ticker}</p>
              <p className="mt-1 text-lg text-soft">{nearCoin.stageText}</p>
              <p className="mt-1 text-sm text-muted">{tracesLine(traces[nearCoin.slug] ?? NO_TRACES)}</p>
              {nearCoin.party && (
                <p className="mt-1 max-w-[640px] text-sm font-medium text-ink">
                  {capFrom === nearCoin.slug
                    ? `Thanks for coming to $${nearCoin.ticker}’s graduation party. Your pet is wearing a graduation cap. +${PARTY_ACORNS} acorns.`
                    : partyLine(nearCoin.ticker)}{' '}
                  <a
                    href={`https://x.com/intent/post?text=${encodeURIComponent(partyPost(nearCoin.ticker))}&url=${encodeURIComponent(`https://${nearCoin.slug}.solborn.xyz`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-4"
                  >
                    Share on X
                  </a>
                </p>
              )}
              {nearCoin.warm && <p className="mt-1 text-sm font-medium text-ink">{warmLine(nearCoin.ticker)}</p>}
              <div className="mt-5 flex flex-wrap gap-3">
                <button type="button" className={accentButton} disabled={busy} onClick={() => void petIt(nearCoin)}>
                  Pet
                </button>
                <button type="button" className={outlineButton} disabled={busy || flowered.has(nearCoin.slug)} onClick={() => void leaveFlower(nearCoin)}>
                  {flowered.has(nearCoin.slug) ? 'Flower left' : 'Leave a flower'}
                </button>
                {asksToday(nearCoin.stage) && (
                  <Link className={outlineButton} href={`/run?c=${nearCoin.slug}`}>
                    Run its chart
                  </Link>
                )}
                <a className={outlineButton} href={`https://${nearCoin.slug}.solborn.xyz`}>
                  Coin page
                </a>
              </div>
              <p className="mt-3 text-sm text-muted">{note ?? (
                  <>
                    Each pet counts toward today’s Most loved board.<span className="pointer-coarse:hidden"> Press E to pet.</span>
                  </>
                )}</p>
              <RequestBlock
                coin={nearCoin}
                ask={asks.get(nearCoin.slug) ?? null}
                me={vme}
                snacks={snacks}
                busy={busy}
                nearTicker={tickerOf(asks.get(nearCoin.slug)?.near ?? null)}
                playing={playing?.slug === nearCoin.slug}
                onFeed={() => void feed(nearCoin)}
                onPlay={() => setPlaying(nearCoin)}
                onGameDone={(score) => {
                  setPlaying(null)
                  void act({ action: 'game', slug: nearCoin.slug, score }, thanks(nearCoin.ticker))
                }}
                onGiveBack={() => void giveBack(nearCoin)}
              />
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
          {view.kind === 'map' && (
            <Shop
              me={vme}
              note={shopNote}
              onBuy={(id, name) => void act({ action: 'buy', hat: id }, `${name} bought. Your pet is wearing it.`, setShopNote)}
              onWear={(id, name) => void act({ action: 'wear', hat: id }, id ? `Your pet put on the ${name.toLowerCase()}.` : 'Hat off.', setShopNote)}
            />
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
      {view.kind === 'street' && coins && street.length > 0 && (
        <Neighbours list={here} tickerOf={tickerOf} waved={waved} note={waveNote} onWave={(n) => void wave(n)} />
      )}
    </>
  )
}

function RequestBlock(props: {
  coin: VillageCoin
  ask: Ask | null
  me: VillageMe | null
  snacks: number | null
  busy: boolean
  nearTicker: string | null
  playing: boolean
  onFeed: () => void
  onPlay: () => void
  onGameDone: (score: number) => void
  onGiveBack: () => void
}) {
  const { coin, ask, me } = props
  if (!ask) return null
  const done = me?.done.includes(coin.slug)
  return (
    <div className="mt-8 border-t border-line pt-6">
      <p className={sectionLabel}>(Today it asks)</p>
      <p className="mt-2 max-w-[640px] text-lg leading-snug">
        {done ? `Done for today. $${coin.ticker} says thanks.` : requestText(ask.kind, coin.ticker, ask.item, props.nearTicker)}
      </p>
      {!done && !me && <p className="mt-2 text-sm text-muted">Open /pet once to hatch your own pet, then come back to help.</p>}
      {!done && me && (
        <div className="mt-4">
          {ask.kind === 'feed' && (
            <button type="button" className={outlineButton} disabled={props.busy} onClick={props.onFeed}>
              Give a snack{props.snacks !== null ? ` · ${props.snacks} left` : ''}
            </button>
          )}
          {ask.kind === 'game' &&
            (props.playing ? (
              <CandleGame stage={coin.stage} variant={coin.variant} beta={coin.beta} onDone={props.onGameDone} />
            ) : (
              <button type="button" className={outlineButton} onClick={props.onPlay}>
                Play Candles
              </button>
            ))}
          {ask.kind === 'find' &&
            (me.carry === coin.slug ? (
              <button type="button" className={outlineButton} disabled={props.busy} onClick={props.onGiveBack}>
                Give back the {ITEMS[ask.item]}
              </button>
            ) : (
              <p className="text-sm text-muted">Walk over the {ITEMS[ask.item]} to pick it up, then come back here.</p>
            ))}
        </div>
      )}
    </div>
  )
}

const LISTED = 8

/** The other pets on this street, with a wave for each. */
function Neighbours(props: {
  list: Neighbour[]
  tickerOf: (slug: string) => string | null
  waved: Set<string>
  note: string | null
  onWave: (n: Neighbour) => void
}) {
  const { list } = props
  return (
    <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-ink pb-16 pt-10">
      <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>(Neighbours)</h2>
      <div className="min-w-0 flex-[999_1_560px]">
      {list.length === 0 ? (
        <p className="text-lg leading-snug text-muted">Nobody else has walked down this street in the last day.</p>
      ) : (
        <>
          <p className="text-lg leading-snug">
            {list.length === 1 ? 'Another player’s pet stopped by' : `${list.length} other players’ pets stopped by`} in the last day.
          </p>
          <ul className="m-0 mt-3 list-none p-0">
            {list.slice(0, LISTED).map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-4 border-b border-line py-2.5">
                <span className="min-w-0">
                  <span className="font-bold">{n.name}</span>
                  {n.og && <span className="font-bold"> · OG #{n.og}</span>}
                  <span className="text-muted"> · by ${props.tickerOf(n.slug)}</span>
                </span>
                <button type="button" className={pillButton} disabled={props.waved.has(n.id)} aria-label={`Wave at ${n.name}`} onClick={() => props.onWave(n)}>
                  {props.waved.has(n.id) ? 'Waved' : 'Wave'}
                </button>
              </li>
            ))}
          </ul>
          {list.length > LISTED && <p className="mt-2 text-sm text-muted">And {list.length - LISTED} more.</p>}
        </>
      )}
      {props.note && (
        <p role="status" className="mt-3 text-sm font-medium">
          {props.note}
        </p>
      )}
      </div>
    </section>
  )
}

function HatIcon({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, 16, 12)
    D.art(g, D.HAT_ART[id], 8, 9)
  }, [id])
  return <canvas ref={ref} width={16} height={12} aria-hidden="true" className="h-[36px] w-[48px] [image-rendering:pixelated]" />
}

function Shop(props: {
  me: VillageMe | null
  note: string | null
  onBuy: (id: string, name: string) => void
  onWear: (id: string | null, name: string) => void
}) {
  const { me } = props
  return (
    <div className="mt-14">
      <p className={sectionLabel}>(Acorn shop)</p>
      <p className="mt-2 max-w-[640px] text-lg leading-snug">
        {me
          ? `You have ${me.acorns} ${me.acorns === 1 ? 'acorn' : 'acorns'}. Help coin pets with what they ask for to earn more, up to ${me.cap} a day.`
          : 'Help coin pets with what they ask for to earn acorns, then spend them on hats for your pet.'}
      </p>
      <ul className="m-0 mt-4 list-none p-0">
        {HATS.map((h) => {
          const owned = me?.hats.includes(h.id)
          const worn = me?.hat === h.id
          return (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3">
              <span className="flex items-center gap-4 text-lg font-bold">
                <HatIcon id={h.id} />
                {h.name}
              </span>
              {h.gift && !owned ? (
                <span className="text-muted">{h.gift}</span>
              ) : !me ? (
                <span className="text-muted">{h.price} acorns</span>
              ) : worn ? (
                <button type="button" className={pillButton} onClick={() => props.onWear(null, h.name)}>
                  Take off
                </button>
              ) : owned ? (
                <button type="button" className={pillButton} onClick={() => props.onWear(h.id, h.name)}>
                  Wear
                </button>
              ) : (
                <button type="button" className={pillButton} disabled={me.acorns < h.price} onClick={() => props.onBuy(h.id, h.name)}>
                  Buy · {h.price}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {props.note && <p className="mt-3 text-sm text-muted">{props.note}</p>}
    </div>
  )
}
