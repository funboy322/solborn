'use client'

/**
 * Chart run: your own pet runs along a coin's real price chart, candle by
 * candle, with a bear behind it. One button. The level comes from /api/run,
 * the rules from lib/run; this draws it, listens and keeps your best.
 */

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accentButton, outlineButton, pillButton } from '@/components/kit/styles'
import { setWinter } from '@/components/village/draw'
import { isHolidays } from '@/lib/holidays'
import type { PetMood, PetStage } from '@/lib/pet/sprite'
import { readChart } from '@/lib/run/candles'
import { BLOCK_W, candlesIn, type Block } from '@/lib/run/level'
import { ACORN_Y, STEP, blockAt, candlesPassed, startRun, step, type Run } from '@/lib/run/physics'
import { RUN_ACORNS } from '@/lib/village/requests'
import type { VillageCoin } from '@/lib/village/snapshot'
import { PUFF_MS, VIEW_H, drawRun, type Look, type Puff } from './draw-run'

const SCALE = 2
const WIDE = 320
const NARROW = 216
const LISTED = 12
/** After a run ends, keys and taps are ignored this long, so a late jump doesn't start the next one. */
const REST_MS = 450
/** The picture shakes this long when a run ends. */
const SHAKE_MS = 260

interface Chart {
  slug: string
  ticker: string
  level: Block[]
  real: boolean
  hours: number
  why?: 'few' | 'busy'
  ask?: string
}

interface Result {
  candles: number
  acorns: number
  how: 'gap' | 'bear'
  best: number
  record: boolean
}

const bestKey = (slug: string) => `run:best:${slug}`
function readBest(slug: string): number {
  try {
    const n = Number(localStorage.getItem(bestKey(slug)))
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  } catch {
    return 0
  }
}

const candles = (n: number) => `${n} ${n === 1 ? 'candle' : 'candles'}`

/** Charts this browser read itself, kept as long as the server keeps its own. */
const own = new Map<string, { chart: Chart; at: number }>()
const OWN_MS = 10 * 60 * 1000

/** The server's chart, or this browser's own reading when the server couldn't get fresh prices. */
async function freshest(c: Chart): Promise<Chart> {
  if (!c.ask) return c
  const kept = own.get(c.slug)
  if (kept && Date.now() - kept.at < OWN_MS) return kept.chart
  try {
    const read = await readChart(c.ask)
    const chart: Chart = read ? { ...c, level: read.level, real: true, hours: read.hours, why: undefined } : c.real ? c : { ...c, why: 'few' }
    own.set(c.slug, { chart, at: Date.now() })
    return chart
  } catch {
    return c
  }
}

/** Short square-wave blips, made on the spot. */
function makeSound() {
  let ctx: AudioContext | null = null
  return (kind: 'jump' | 'acorn' | 'over') => {
    try {
      ctx ??= new AudioContext()
      void ctx.resume()
      const o = ctx.createOscillator()
      const v = ctx.createGain()
      const now = ctx.currentTime
      const [from, to, len] = kind === 'jump' ? [300, 520, 0.09] : kind === 'acorn' ? [780, 1170, 0.1] : [260, 70, 0.35]
      o.type = 'square'
      o.frequency.setValueAtTime(from, now)
      o.frequency.exponentialRampToValueAtTime(to, now + len)
      v.gain.setValueAtTime(0.045, now)
      v.gain.exponentialRampToValueAtTime(0.0001, now + len)
      o.connect(v).connect(ctx.destination)
      o.start(now)
      o.stop(now + len)
    } catch {
      // No sound is fine.
    }
  }
}

export function RunGame() {
  const [coins, setCoins] = useState<VillageCoin[]>([])
  const [chart, setChart] = useState<Chart | null>(null)
  const [failed, setFailed] = useState(false)
  const [phase, setPhase] = useState<'ready' | 'running' | 'over'>('ready')
  const [score, setScore] = useState({ candles: 0, acorns: 0 })
  const [result, setResult] = useState<Result | null>(null)
  const [paid, setPaid] = useState<string | null>(null)
  const [best, setBest] = useState(0)
  const [narrow, setNarrow] = useState(false)
  const [sound, setSound] = useState(true)
  const [look, setLook] = useState<Look>({ pet: { stage: 1, mood: 'happy', variant: 3, beta: false }, hat: null })

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const run = useRef<Run | null>(null)
  const input = useRef({ press: false, held: false })
  const endedAt = useRef(0)
  const wanted = useRef<string | null>(null)
  const soundOn = useRef(true)
  const [play] = useState(makeSound)

  const load = useCallback(async (slug: string) => {
    wanted.current = slug
    setFailed(false)
    try {
      const res = await fetch(`/api/run?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' })
      const body = await res.json()
      const good = res.ok && Array.isArray(body.level)
      const next: Chart | null = good ? await freshest(body) : null
      if (wanted.current !== slug) return
      if (!next) return setFailed(true)
      run.current = startRun(next.level)
      setChart(next)
      setBest(readBest(slug))
      setPhase('ready')
      setResult(null)
      setPaid(null)
      setScore({ candles: 0, acorns: 0 })
    } catch {
      if (wanted.current === slug) setFailed(true)
    }
  }, [])

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('c')?.toLowerCase()
    const first = setTimeout(() => void load(asked && /^[a-z0-9-]{1,64}$/.test(asked) ? asked : 'sborn'), 0)
    fetch('/api/village', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { coins?: VillageCoin[] } | null) => setCoins((b?.coins ?? []).filter((c) => c.stage > 0)))
      .catch(() => {})
    fetch('/api/tama', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (b: { pet?: { stage: PetStage; mood: PetMood; variant: number } } | null) => {
        if (!b?.pet) return
        // An egg can't run: it hatches for the occasion.
        const pet = { stage: Math.max(1, b.pet.stage) as PetStage, mood: 'happy' as const, variant: b.pet.variant, beta: false }
        const me = await fetch('/api/village/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        setLook({ pet, hat: me?.me?.hat ?? null })
      })
      .catch(() => {})
    const media = window.matchMedia('(max-width: 640px)')
    const fit = () => setNarrow(media.matches)
    fit()
    media.addEventListener('change', fit)
    return () => {
      clearTimeout(first)
      media.removeEventListener('change', fit)
    }
  }, [load])

  const begin = useCallback(() => {
    if (!chart) return
    run.current = startRun(chart.level)
    input.current = { press: false, held: false }
    setResult(null)
    setPaid(null)
    setScore({ candles: 0, acorns: 0 })
    setPhase('running')
    canvasRef.current?.focus({ preventScroll: true })
  }, [chart])

  const finish = useCallback(
    (c: Chart, r: Run) => {
      const passed = candlesPassed(c.level, r.x)
      const before = readBest(c.slug)
      const top = Math.max(before, passed)
      try {
        localStorage.setItem(bestKey(c.slug), String(top))
      } catch {}
      endedAt.current = performance.now()
      setBest(top)
      setResult({ candles: passed, acorns: r.acorns, how: r.over ?? 'bear', best: top, record: passed > before && before > 0 })
      setPhase('over')
      if (r.acorns === 0) return
      fetch('/api/village/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run', slug: c.slug, acorns: r.acorns }),
      })
        .then(async (res) => {
          if (!res.ok) return
          const { earned } = (await res.json()) as { earned?: number }
          setPaid(earned ? `+${earned} ${earned === 1 ? 'acorn' : 'acorns'} for the village shop.` : `This chart already paid its ${RUN_ACORNS} acorns today.`)
        })
        .catch(() => {})
    },
    [],
  )

  // The loop: fixed steps for the rules, one drawing per frame.
  const width = narrow ? NARROW : WIDE
  useEffect(() => {
    const canvas = canvasRef.current
    const screen = canvas?.getContext('2d')
    if (!canvas || !screen || !chart) return
    const scene = document.createElement('canvas')
    scene.width = width
    scene.height = VIEW_H
    const g = scene.getContext('2d')!
    const winter = isHolidays(Date.now())
    setWinter(winter)
    const { level } = chart
    let raf = 0
    let last = performance.now()
    let owed = 0
    let bearY = level[0].h
    let shown = -1
    let shownAcorns = -1
    let puffs: Puff[] = []
    let lostAt = 0
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const r = run.current ?? (run.current = startRun(level))
      if (phase === 'running') {
        owed += dt
        while (owed >= STEP && !r.over) {
          owed -= STEP
          const event = step(level, r, input.current)
          input.current.press = false
          if (soundOn.current && event && event !== 'land') play(event)
          if (event === 'acorn') puffs.push({ kind: 'spark', x: r.x, y: blockAt(level, Math.floor(r.x / BLOCK_W)).h + ACORN_Y, at: now })
          else if (event && event !== 'over') puffs.push({ kind: 'dust', x: r.x, y: r.y, at: now })
        }
        const passed = candlesPassed(level, r.x)
        if (passed !== shown || r.acorns !== shownAcorns) {
          shown = passed
          shownAcorns = r.acorns
          setScore({ candles: passed, acorns: r.acorns })
        }
      }
      const under = blockAt(level, Math.floor((r.cam + 14) / BLOCK_W))
      if (!under.gap) bearY += (under.h - bearY) * Math.min(1, dt * 14)
      puffs = puffs.filter((p) => now - p.at < PUFF_MS)
      drawRun(g, width, level, r, look, bearY, puffs, phase === 'over' ? 0 : now, winter)
      screen.imageSmoothingEnabled = false
      if (phase === 'running' && r.over && !lostAt) lostAt = now
      const shake = lostAt && !calm ? Math.round((1 - (now - lostAt) / SHAKE_MS) * 8) * (Math.floor(now / 40) % 2 ? 1 : -1) : 0
      screen.drawImage(scene, shake, 0, width * SCALE, VIEW_H * SCALE)
      if (lostAt && now - lostAt >= SHAKE_MS) {
        finish(chart, r)
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [chart, phase, look, width, finish, play])

  /** The one button. */
  const press = useCallback(() => {
    if (phase === 'running') {
      input.current = { press: true, held: true }
      return
    }
    if (phase === 'over' && performance.now() - endedAt.current < REST_MS) return
    begin()
  }, [phase, begin])
  const release = useCallback(() => {
    input.current.held = false
  }, [])

  useEffect(() => {
    const isJump = (e: KeyboardEvent) => [' ', 'ArrowUp', 'w', 'W'].includes(e.key)
    const busy = (e: KeyboardEvent) => e.target instanceof HTMLElement && e.target !== canvasRef.current && Boolean(e.target.closest('button, a, input, textarea, select'))
    const down = (e: KeyboardEvent) => {
      if (!isJump(e) || busy(e) || e.metaKey || e.ctrlKey || e.altKey) return
      e.preventDefault()
      if (!e.repeat) press()
    }
    const up = (e: KeyboardEvent) => isJump(e) && release()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', release)
    }
  }, [press, release])

  const lap = chart ? candlesIn(chart.level) : 0
  const share =
    chart && result
      ? `https://x.com/intent/post?text=${encodeURIComponent(
          `my pet outran the bear for ${candles(result.candles)} on ${chart.real ? `$${chart.ticker}'s real chart` : `$${chart.ticker}'s practice hills`}\n\nbeat that`,
        )}&url=${encodeURIComponent(`https://solborn.xyz/run?c=${chart.slug}`)}`
      : '#'

  return (
    <>
      <section className="pb-6 pt-[clamp(28px,4vw,56px)]">
        <h1 className="text-[clamp(40px,8vw,104px)] font-black uppercase leading-[0.9] tracking-[-0.05em]">Run the chart</h1>
        <p className="mt-4 max-w-[640px] text-[clamp(16px,1.5vw,20px)] leading-snug text-[#3A3A3A]">
          Every candle is a step, every quiet stretch is a hole, and there’s a bear behind you.{' '}
          <span className="pointer-coarse:hidden">Space to jump, hold it to jump higher, press again in the air.</span>
          <span className="hidden pointer-coarse:inline">Tap to jump, hold to jump higher, tap again in the air.</span>
        </p>
      </section>

      <div className="relative w-full max-w-[960px]">
        <div className="flex items-baseline justify-between gap-4 pb-2 text-base">
          <span className="font-bold">
            {chart ? `$${chart.ticker}` : ' '}
            <span className="font-normal text-[#555555]">
              {chart && (chart.real ? ` · ${chart.hours} ${chart.hours === 1 ? 'hour' : 'hours'} of trading` : ' · practice hills')}
            </span>
          </span>
          <span className="tabular-nums">
            <span className="font-bold text-[#6B2FD9]">{score.candles}</span>
            {phase !== 'over' && lap > 0 && <span className="text-[#555555]">/{lap * Math.max(1, Math.ceil(score.candles / lap))}</span>}
            {score.acorns > 0 && <span className="ml-3">{score.acorns} {score.acorns === 1 ? 'acorn' : 'acorns'}</span>}
          </span>
        </div>
        <div className="relative">
          <canvas
            ref={canvasRef}
            width={width * SCALE}
            height={VIEW_H * SCALE}
            tabIndex={0}
            role="img"
            aria-label={chart ? `Your pet running along $${chart.ticker}’s chart with a bear behind it. Space jumps.` : 'Loading the chart'}
            onPointerDown={(e) => {
              e.preventDefault()
              canvasRef.current?.focus({ preventScroll: true })
              press()
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="block w-full cursor-pointer touch-none select-none border-[1.5px] border-[#0A0A0A] bg-[#DCF0F8] [-webkit-touch-callout:none] [image-rendering:pixelated] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#6B2FD9]"
            style={{ aspectRatio: `${width} / ${VIEW_H}` }}
          />
          {phase === 'ready' && chart && (
            <button type="button" onClick={begin} className={`${accentButton} absolute left-1/2 top-[30%] min-h-[52px] -translate-x-1/2 px-8 text-lg`}>
              Run
            </button>
          )}
          {phase === 'over' && result && chart && (
            <div className="absolute left-1/2 top-1/2 w-[min(320px,86%)] -translate-x-1/2 -translate-y-1/2 border-[1.5px] border-[#0A0A0A] bg-white p-4 text-center">
              <p className="m-0 text-sm text-[#555555]">{result.how === 'gap' ? 'You fell where nobody traded.' : 'The bear got you.'}</p>
              <p className="m-0 mt-1 text-[clamp(26px,3vw,36px)] font-black leading-none tracking-[-0.03em]">{candles(result.candles)}</p>
              <p className="m-0 mt-1.5 text-sm">{result.record ? 'Your new best.' : `Your best is ${result.best}.`}</p>
              <div className="mt-3 flex justify-center gap-2">
                <button type="button" className={accentButton} onClick={begin}>
                  Again
                </button>
                <a className={`${outlineButton} no-underline`} href={share} target="_blank" rel="noopener noreferrer">
                  Post on X
                </a>
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-3 text-sm text-[#555555]">
          <span role="status" aria-live="polite">
            {failed
              ? 'Couldn’t load that chart. Pick another one or try again.'
              : (paid ??
                (chart && !chart.real
                  ? chart.why === 'busy'
                    ? `Couldn’t read $${chart.ticker}’s prices just now, so these hills are made up. Try again in a minute.`
                    : `$${chart.ticker} has too few trades for a real chart yet, so these hills are made up.`
                  : best > 0
                    ? `Your best here is ${candles(best)}.`
                    : 'The chart follows the market, so the run changes through the day.'))}
          </span>
          <button
            type="button"
            className="min-h-9 underline underline-offset-4"
            aria-pressed={!sound}
            onClick={() => {
              soundOn.current = !sound
              setSound(!sound)
            }}
          >
            {sound ? 'Mute' : 'Sound on'}
          </button>
        </div>
      </div>

      {coins.length > 1 && (
        <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-[#0A0A0A] pt-8">
          <h2 className="flex-[1_1_200px] text-sm font-medium text-[#555555]">(Pick a chart)</h2>
          <div className="flex min-w-0 flex-[999_1_560px] flex-wrap gap-2">
            {coins.slice(0, LISTED).map((c) => (
              <button
                key={c.slug}
                type="button"
                aria-pressed={chart?.slug === c.slug}
                disabled={phase === 'running'}
                className={pillButton + (chart?.slug === c.slug ? ' !bg-[#0A0A0A] !text-white' : '')}
                onClick={() => void load(c.slug)}
              >
                ${c.ticker}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-[#0A0A0A] pb-20 pt-8">
        <h2 className="flex-[1_1_200px] text-sm font-medium text-[#555555]">(Rules)</h2>
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 text-lg leading-snug [&>p]:max-w-[720px]">
          <p className="m-0">Purple candles closed higher, dark ones closed lower. A pole on top is a price that didn’t hold: jump over it.</p>
          <p className="m-0">
            Acorns sit on the busiest candles. Each chart pays up to {RUN_ACORNS} a day, and they buy hats in the{' '}
            <Link href="/village" className="underline underline-offset-4">
              village
            </Link>
            .
          </p>
          <p className="m-0 text-sm text-[#555555]">
            Prices from{' '}
            <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              GeckoTerminal
            </a>
            , refreshed every ten minutes and evened out so every chart can be finished. It’s a game, not advice. Your best is kept in this browser.
          </p>
        </div>
      </section>
    </>
  )
}
