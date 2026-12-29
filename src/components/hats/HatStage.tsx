'use client'

/**
 * The top of /hats: one pet on a big stage and the ten to pick from. Picking
 * one repaints the stage in squares, drops the hat on and changes the weather.
 * Poke the pet and it jumps. With reduced motion everything just appears.
 */

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { OG_SLOTS } from '@/lib/village/og-hat'
import { OG_FLOOR, bodyDots, hatDots, inkOn, itemDots, type Dot } from '@/lib/village/og-draw'
import { OG_PETS, type OgPet } from '@/lib/village/og-set'

type Ctx = CanvasRenderingContext2D

/** What is in the air around each pet, in the order of OG_PETS. */
interface Air {
  rows: string[]
  colors: Record<string, string>
  /** Cells a second, sideways and down. */
  vx: number
  vy: number
  sway?: number
  twinkle?: boolean
}
const AIR: Air[] = [
  { rows: ['.W.', 'GGG', 'GGG', 'GGG', '.W.'], colors: { G: '#2FBF71', W: '#FFFFFF' }, vx: 0, vy: -3 },
  { rows: ['P.', 'PP'], colors: { P: '#FF8FB1' }, vx: 1.5, vy: 3.5, sway: 2 },
  { rows: ['.L', 'LL'], colors: { L: '#5E9B62' }, vx: -1, vy: 3, sway: 3 },
  { rows: ['W'], colors: { W: '#FFF3C4' }, vx: 0, vy: 0, twinkle: true },
  { rows: ['.WWWW.', 'WWWWWW'], colors: { W: '#FFFFFF' }, vx: 2, vy: 0 },
  { rows: ['.W.', 'W.W', '.W.'], colors: { W: '#FFFFFF' }, vx: 0, vy: -4, sway: 1 },
  { rows: ['W', 'W'], colors: { W: '#F0A08F' }, vx: 0.5, vy: -3, sway: 2 },
  { rows: ['.W.', 'WWW', '.W.'], colors: { W: '#FFF6CF' }, vx: 0, vy: 0, twinkle: true },
  { rows: ['D', 'D'], colors: { D: '#CFE6F7' }, vx: -4, vy: 26 },
  { rows: ['.K.', 'KKK'], colors: { K: '#A9C53A' }, vx: 0, vy: 2, sway: 2 },
]

const WIPE = 520
const HAT_FROM = 260
const HAT_LANDS = 620
const JUMP = 460

const clamp = (v: number) => Math.min(1, Math.max(0, v))
/** The same number for the same input, so the weather doesn't flicker on resize. */
const rand = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return v - Math.floor(v)
}
const hop = (p: number, height: number) => (p <= 0 || p >= 1 ? 0 : Math.round(Math.sin(p * Math.PI) * height))

interface Size {
  w: number
  h: number
  /** Screen pixels per art pixel. */
  cell: number
  /** Where the 32x32 picture's corner is, in art pixels. */
  ox: number
  oy: number
}

function sizeOf(w: number, h: number): Size {
  const wide = w >= 720
  const cell = Math.max(5, Math.floor(wide ? Math.min(h / 34, w / 62) : w / 36))
  const cols = w / cell
  const rows = h / cell
  return {
    w,
    h,
    cell,
    ox: Math.round(wide ? cols * 0.97 - 33 : (cols - 30) / 2),
    oy: Math.round(wide ? rows - 5 - OG_FLOOR : rows * 0.66 - OG_FLOOR),
  }
}

function dots(g: Ctx, s: Size, list: Dot[], dy = 0) {
  for (const d of list) {
    g.fillStyle = d.c
    g.fillRect((s.ox + d.x) * s.cell, (s.oy + d.y + dy) * s.cell, s.cell, s.cell)
  }
}

function weather(g: Ctx, s: Size, i: number, time: number, floor: number) {
  const air = AIR[i]
  const cols = Math.ceil(s.w / s.cell)
  const count = Math.round((cols * floor) / (air.vy > 10 ? 40 : 110))
  for (let k = 0; k < count; k++) {
    const speed = 0.7 + rand(k + 50) * 0.6
    const spanX = cols + 12
    const spanY = floor + 12
    const t = time / 1000
    let x = rand(k) * spanX + air.vx * speed * t + (air.sway ? Math.sin(t * 1.3 + k) * air.sway : 0)
    let y = rand(k + 100) * spanY + air.vy * speed * t
    x = Math.round((((x % spanX) + spanX) % spanX) - 6)
    y = Math.round((((y % spanY) + spanY) % spanY) - 6)
    if (air.twinkle && Math.sin(t * 1.6 + k * 2.4) < -0.2) continue
    g.globalAlpha = 0.35 + rand(k + 200) * 0.4
    air.rows.forEach((row, j) =>
      [...row].forEach((c, n) => {
        if (c === '.' || y + j >= floor) return
        g.fillStyle = air.colors[c]
        g.fillRect((x + n) * s.cell, (y + j) * s.cell, s.cell, s.cell)
      }),
    )
  }
  g.globalAlpha = 1
}

/** `since` is the time since this pet was picked, `poked` since it was last touched. */
function scene(g: Ctx, s: Size, i: number, time: number, since: number, poked: number) {
  const pet: OgPet = OG_PETS[i]
  const floor = s.oy + OG_FLOOR - 1
  g.fillStyle = pet.sky
  g.fillRect(0, 0, s.w, s.h)
  weather(g, s, i, time, floor)
  g.fillStyle = pet.ground
  g.fillRect(0, floor * s.cell, s.w, s.h - floor * s.cell)

  const jump = hop(poked / JUMP, 7)
  const air = jump > 0
  const fall = clamp((since - HAT_FROM) / (HAT_LANDS - HAT_FROM))
  const hatUp = since < HAT_LANDS ? Math.round((1 - fall * fall) * (s.oy + 20)) : hop((since - HAT_LANDS) / 260, 2)
  const pressed = since >= HAT_LANDS && since < HAT_LANDS + 120
  const landed = poked >= JUMP && poked < JUMP + 120
  const breath = pet.mood === 'asleep' ? 0 : Math.floor(time / 620) % 2
  const frame = !air && (pressed || landed || breath) ? 1 : 0
  const blink = pet.mood === 'calm' && time % 3400 < 130
  const mood = air ? 'happy' : blink ? 'asleep' : pet.mood

  // A sleeping sprite brings its own Zzz; the blink must not.
  const body = bodyDots(pet, mood, frame)
  dots(g, s, body.filter((d) => d.y >= 17 && d.x < 21), -jump)
  dots(g, s, hatDots(), frame - jump - hop((poked - 60) / JUMP, 5) - hatUp)
  const itemIn = clamp((since - HAT_LANDS) / 200)
  if (itemIn > 0) dots(g, s, itemDots(pet), -hop((since - HAT_LANDS) / 320, 4) - hop((poked - 140) / JUMP, 4))
  if (pet.mood === 'asleep' && !air && since > HAT_LANDS) {
    for (let k = 0; k < 2; k++) {
      const p = ((time / 2600 + k / 2) % 1 + 1) % 1
      const x = 21 + Math.round(p * 4)
      const y = 14 - Math.round(p * 12)
      g.globalAlpha = p > 0.75 ? 0.4 : 1
      dots(g, s, ['#####', '...#.', '..#..', '.#...', '#####'].flatMap((r, j) => [...r].flatMap((c, n) => (c === '#' ? [{ x: x + n, y: y + j, c: '#FFFFFF' }] : []))))
      g.globalAlpha = 1
    }
  }
}

function useStage(picked: number) {
  const ref = useRef<HTMLCanvasElement>(null)
  const look = useRef({ now: picked, before: picked, at: -1e6, poked: -1e6 })
  const redraw = useRef<() => void>(() => {})

  useEffect(() => {
    const l = look.current
    if (l.now === picked) return
    look.current = { now: picked, before: l.now, at: performance.now(), poked: -1e6 }
    redraw.current()
  }, [picked])

  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d')
    if (!canvas || !g) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const old = document.createElement('canvas')
    const og = old.getContext('2d')
    if (!og) return
    let size = sizeOf(canvas.clientWidth, canvas.clientHeight)
    let seen = true
    let id = 0

    function draw(now: number) {
      if (!g || !og || !canvas) return
      const l = look.current
      const since = now - l.at
      if (still.matches) return scene(g, size, l.now, 1000, 1e6, 1e6)
      const p = since / WIPE
      scene(g, size, l.now, now, since, now - l.poked)
      if (p >= 1) return
      // The old stage shrinks away in squares, corner to corner.
      old.width = canvas.width
      old.height = canvas.height
      og.setTransform(g.getTransform())
      scene(og, size, l.before, now, 1e6, 1e6)
      const tile = size.cell * 4
      const cols = Math.ceil(size.w / tile)
      const rows = Math.ceil(size.h / tile)
      const k = canvas.width / size.w
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const side = Math.round(tile * (1 - clamp(p * 2 - (x + y) / (cols + rows - 2))))
          if (side <= 0) continue
          const px = x * tile + (tile - side) / 2
          const py = y * tile + (tile - side) / 2
          g.drawImage(old, px * k, py * k, side * k, side * k, px, py, side, side)
        }
    }
    function loop(now: number) {
      draw(now)
      id = seen && !still.matches ? requestAnimationFrame(loop) : 0
    }
    const wake = () => {
      if (!id) id = requestAnimationFrame(loop)
    }
    function fit() {
      if (!canvas || !g) return
      const k = Math.min(2, window.devicePixelRatio || 1)
      size = sizeOf(canvas.clientWidth, canvas.clientHeight)
      canvas.width = Math.round(size.w * k)
      canvas.height = Math.round(size.h * k)
      g.setTransform(k, 0, 0, k, 0, 0)
      draw(performance.now())
      wake()
    }
    redraw.current = wake
    const resized = new ResizeObserver(fit)
    resized.observe(canvas)
    const visible = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      if (seen) wake()
    })
    visible.observe(canvas)
    still.addEventListener('change', wake)
    return () => {
      cancelAnimationFrame(id)
      resized.disconnect()
      visible.disconnect()
      still.removeEventListener('change', wake)
      redraw.current = () => {}
    }
  }, [])

  return {
    ref,
    poke: () => {
      if (performance.now() - look.current.poked > JUMP) look.current.poked = performance.now()
    },
  }
}

function statusLine(n: number, taken: number | null): string {
  if (taken === null) return `Hat ${n} of ${OG_SLOTS}`
  if (n <= taken) return 'Taken'
  const before = n - taken - 1
  return before === 0 ? 'Free, and the next one out' : `Free, after ${before} more`
}

export function HatStage({ taken }: { taken: number | null }) {
  const left = taken === null ? null : Math.max(0, OG_SLOTS - taken)
  const [picked, setPicked] = useState(taken === null ? 0 : Math.min(taken, OG_SLOTS - 1))
  const { ref, poke } = useStage(picked)

  // /hats#4 opens on number four.
  useEffect(() => {
    const read = () => {
      const n = Number(window.location.hash.slice(1))
      if (Number.isInteger(n) && n >= 1 && n <= OG_SLOTS) setPicked(n - 1)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  function pick(i: number) {
    setPicked(i)
    window.history.replaceState(null, '', `#${i + 1}`)
  }

  const pet = OG_PETS[picked]
  const ink = inkOn(pet)
  const paper = ink === '#FFFFFF' ? '#0A0A0A' : '#FFFFFF'
  return (
    <section className="pb-[72px] pt-[clamp(20px,2.4vw,32px)]">
      <div
        className="relative h-[clamp(540px,68vh,680px)] overflow-hidden transition-colors duration-300 max-md:h-[550px]"
        style={{ background: pet.sky, color: ink }}
      >
        <canvas ref={ref} onPointerDown={poke} aria-hidden className="absolute inset-0 h-full w-full cursor-pointer" />
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-[clamp(20px,3vw,40px)]">
          <h1 className="m-0 text-[clamp(44px,8vw,108px)] font-black uppercase leading-[0.9] tracking-[-0.05em] [word-spacing:0.08em]">
            Ten hats.
            <br />
            {left === null ? 'No more.' : left === 0 ? 'All gone.' : `${left} left.`}
          </h1>
          <div className="md:max-w-[400px]">
            <div key={picked} className="hat-words" aria-live="polite">
              <p className="m-0 text-[clamp(26px,3vw,38px)] font-extrabold leading-none tracking-[-0.03em]">
                #{picked + 1} {pet.name}
              </p>
              <p className="m-0 mt-2 text-base leading-snug">
                {pet.coatName} coat, carries: {pet.carries.toLowerCase()}. {statusLine(picked + 1, taken)}.
              </p>
            </div>
            <div className="pointer-events-auto mt-4 flex flex-wrap gap-3">
              <Link
                href="/pet#og-hat"
                className="inline-flex min-h-11 items-center px-5 font-bold no-underline transition-opacity hover:opacity-85"
                style={{ background: ink, color: paper }}
              >
                {left === 0 ? 'I have one' : 'Get a hat'}
              </Link>
              <Link
                href="/village"
                className="inline-flex min-h-11 items-center border-[1.5px] px-5 font-bold no-underline hover:underline"
                style={{ borderColor: ink, color: ink, background: pet.sky }}
              >
                Open the village
              </Link>
            </div>
          </div>
        </div>
      </div>

      <fieldset className="m-0 mt-3 grid min-w-0 grid-cols-10 gap-3 border-0 p-0 max-md:grid-cols-5 max-md:gap-2">
        <legend className="sr-only">Pick a hat</legend>
        {OG_PETS.map((p, i) => (
          <label key={p.name} className="group block cursor-pointer">
            <input
              type="radio"
              name="hat"
              className="peer sr-only"
              checked={i === picked}
              onChange={() => pick(i)}
              aria-label={`Number ${i + 1}, ${p.name}. ${statusLine(i + 1, taken)}`}
            />
            <Image
              src={`/nft/og/${i + 1}.png`}
              alt=""
              width={1024}
              height={1024}
              unoptimized
              className="block h-auto w-full outline-offset-2 transition-transform duration-150 [image-rendering:pixelated] peer-checked:outline peer-checked:outline-[3px] peer-checked:outline-[#0A0A0A] peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-[#6B2FD9] motion-safe:group-hover:-translate-y-1"
            />
            {taken !== null && (
              <span className={`mt-2 block text-sm leading-tight ${i < taken ? 'text-[#555555]' : 'font-bold text-[#6B2FD9]'}`}>
                {i < taken ? 'Taken' : 'Free'}
              </span>
            )}
          </label>
        ))}
      </fieldset>
    </section>
  )
}
