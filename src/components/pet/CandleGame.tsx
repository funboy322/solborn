'use client'

import { useEffect, useRef, useState } from 'react'
import { GRID, petPixels, type PetStage } from '@/lib/pet/sprite'
import { GAME_SECONDS } from '@/lib/pet/tama'

/** Logical pixels across the game screen; drawn scaled up with crisp edges. */
const W = 72
const H = 72
const PET = 18

interface Candle {
  x: number
  y: number
  green: boolean
  speed: number
}

/**
 * Candles: green candles fall, catch them with the pet; red ones cost a point.
 * GAME_SECONDS long. Arrow keys or A/D, or move the pointer over the screen.
 */
export function CandleGame({
  stage,
  variant,
  beta = false,
  onDone,
}: {
  stage: PetStage
  variant: number
  beta?: boolean
  onDone: (score: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [score, setScore] = useState(0)
  const [left, setLeft] = useState(GAME_SECONDS)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    // The pet, shrunk to PET px by sampling its 24-px sprite.
    const css = getComputedStyle(document.documentElement)
    const color = (name: string) => css.getPropertyValue(`--color-${name}`).trim()
    const [page, black, purple, wash, line] = ['page', 'ink', 'accent-ink', 'wash', 'line'].map(color)
    const ink = { k: black, b: beta ? color('beta') : purple, w: page }
    const sprite = petPixels({ stage: Math.max(1, stage) as PetStage, mood: 'happy', variant, frame: 0, beta })
    const scale = PET / GRID
    let x = W / 2
    let target = x
    const keys = { l: false, r: false }
    let candles: Candle[] = []
    let points = 0
    let flash = 0
    let spawn = 0
    const start = performance.now()
    let last = start
    let raf = 0
    let ended = false

    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (['ArrowLeft', 'a', 'A'].includes(e.key)) keys.l = down
      else if (['ArrowRight', 'd', 'D'].includes(e.key)) keys.r = down
      else return
      e.preventDefault()
      target = NaN
    }
    const kd = onKey(true)
    const ku = onKey(false)
    const onPointer = (e: PointerEvent) => {
      const rect = canvas.current!.getBoundingClientRect()
      target = ((e.clientX - rect.left) / rect.width) * W
    }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    canvas.current!.addEventListener('pointermove', onPointer)
    canvas.current!.addEventListener('pointerdown', onPointer)

    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const elapsed = (t - start) / 1000
      const remaining = Math.max(0, GAME_SECONDS - elapsed)
      setLeft(Math.ceil(remaining))

      // Move: keys win while held, otherwise glide toward the pointer.
      if (keys.l || keys.r) x += (keys.r ? 1 : -1) * 70 * dt
      else if (!Number.isNaN(target)) x += (target - x) * Math.min(1, dt * 12)
      x = Math.max(PET / 2, Math.min(W - PET / 2, x))

      // Spawn faster as the round goes on; about one in three is red.
      spawn -= dt
      if (spawn <= 0 && remaining > 0) {
        spawn = Math.max(0.28, 0.7 - elapsed * 0.02)
        candles.push({ x: 3 + Math.random() * (W - 6), y: -8, green: Math.random() > 0.34, speed: 22 + elapsed * 1.6 + Math.random() * 10 })
      }
      const petTop = H - 4 - PET * 0.75
      candles = candles.filter((c) => {
        c.y += c.speed * dt
        if (c.y + 6 >= petTop && c.y <= H - 4 && Math.abs(c.x - x) <= PET / 2) {
          points = Math.max(0, points + (c.green ? 1 : -1))
          if (!c.green) flash = 0.25
          setScore(points)
          return false
        }
        return c.y < H
      })
      flash = Math.max(0, flash - dt)

      ctx.fillStyle = flash > 0 ? wash : page
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = line
      for (let gx = 0; gx < W; gx += 2) ctx.fillRect(gx, H - 3, 1, 1)
      for (const c of candles) {
        ctx.fillStyle = c.green ? purple : black
        ctx.fillRect(Math.round(c.x) - 1, Math.round(c.y) - 2, 1, 8)
        ctx.fillRect(Math.round(c.x) - 2, Math.round(c.y), 3, 5)
      }
      const ox = Math.round(x - PET / 2)
      const oy = H - 4 - PET
      for (const p of sprite) {
        ctx.fillStyle = ink[p.ink]
        ctx.fillRect(ox + Math.floor(p.x * scale), oy + Math.floor(p.y * scale), Math.ceil(scale), Math.ceil(scale))
      }

      if (remaining <= 0 && !ended) {
        ended = true
        done.current(points)
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [stage, variant, beta])

  return (
    <div className="flex w-[clamp(260px,30vw,360px)] flex-none flex-col">
      <div className="flex justify-between text-sm font-bold">
        <span>
          <span className="text-accent-ink">{score}</span> caught
        </span>
        <span>{left}s</span>
      </div>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        className="mt-2 aspect-square w-full touch-none border-[1.5px] border-ink [image-rendering:pixelated]"
        aria-label="Candles game. Catch purple candles, dodge the others."
      />
      <p className="mt-2 text-xs text-muted">Catch purple, dodge the rest. Arrow keys, or move your finger.</p>
    </div>
  )
}
