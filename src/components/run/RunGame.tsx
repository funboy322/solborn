'use client'

/**
 * Chart run: your own pet runs along a coin's real price chart, candle by
 * candle, with a bear behind it. One button. The rules come from lib/run; this
 * draws them and listens.
 *
 * It opens on the run of the day (/api/run/daily): one chart for everyone,
 * with other players' runs beside yours and a board the server checks. Any
 * coin's own chart (/api/run) can be run too, and keeps its best in this browser.
 */

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accentButton, outlineButton, pillButton } from '@/components/kit/styles'
import { setWinter } from '@/components/village/draw'
import { PetSprite } from '@/components/pet/PetBits'
import { isHolidays } from '@/lib/holidays'
import type { PetMood, PetStage } from '@/lib/pet/sprite'
import { readChart } from '@/lib/run/candles'
import { GHOST_LEAD, dayEnds, untilText, type DailyBoard, type DailyView, type Runner } from '@/lib/run/daily'
import { BLOCK_W, candlesIn, type Block } from '@/lib/run/level'
import { ACORN_Y, BEAR_X, STEP, bearAt, blockAt, candlesPassed, startRun, step, type Run } from '@/lib/run/physics'
import { RULES, playback, recorder, type Playback, type Recorder } from '@/lib/run/replay'
import type { BearBrief, BearHit } from '@/lib/village/bear'
import { RUN_ACORNS } from '@/lib/village/requests'
import type { VillageCoin } from '@/lib/village/snapshot'
import { FLAG_H, FLAG_THEIRS, FLAG_YOURS, PUFF_MS, VIEW_H, drawRun, flagBlock, type Flag, type GhostView, type Look, type Puff } from './draw-run'

const SCALE = 2
const WIDE = 320
const NARROW = 216
const LISTED = 12
/** After a run ends, keys and taps are ignored this long, so a late jump doesn't start the next one. */
const REST_MS = 450
/** The picture shakes this long when a run ends. */
const SHAKE_MS = 260
/** How long "Passed …" stays up. */
const PASS_MS = 1300
const LABEL_FONT = '700 13px Inter, system-ui, sans-serif'

interface Chart {
  /** Null on a day whose coin has no page here. */
  slug: string | null
  /** Set for the run of the day. */
  day?: number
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
  /** Crows it ran into. */
  hits: number
  best: number
  record: boolean
}

/** Whether the server has the last daily run yet. */
type Saving = null | 'sending' | 'saved' | 'failed' | 'too-many-pets' | 'day-over' | 'old-rules'

type Board = DailyBoard & Pick<DailyView, 'id' | 'yesterday' | 'rival' | 'bear'>

interface Mark extends Flag {
  names: string[]
  yours: boolean
  passed: boolean
}

type Spot = Pick<Run, 'x' | 'cam' | 'y'>
const spot = ({ x, cam, y }: Run): Spot => ({ x, cam, y })
/** The run a moment before its last step was over: the screen draws more often, or less evenly, than the rules step. */
const between = (a: Spot, r: Run, k: number): Run => ({ ...r, x: a.x + (r.x - a.x) * k, cam: a.cam + (r.cam - a.cam) * k, y: a.y + (r.y - a.y) * k })

const lapText = (lap: number) => (lap === 1 ? 'Lap 2: wider holes, closer bear' : lap === 2 ? 'Lap 3: more crows' : `Lap ${lap + 1}`)
const CROW_TEXT = { low: 'Low crow: jump', high: 'High crow: stay down' } as const
/** How far ahead a crow is when its hint shows, in blocks. */
const CROW_AHEAD = 6

/** Everyone else on the chart: their runs, and flags where they fell. */
interface Field {
  ghosts: (GhostView & { play: Playback; was: Spot })[]
  marks: Mark[]
}

const EMPTY: Field = { ghosts: [], marks: [] }

/** Sets everyone up at the start. The best runner starts furthest ahead, so the pack doesn't run in one spot. */
function fieldOf(level: readonly Block[], b: Board | null): Field {
  if (!b) return EMPTY
  const ghosts = b.ghosts.map((g, i) => {
    const play = playback(level, g.log)
    for (let n = (b.ghosts.length - i) * GHOST_LEAD; n > 0; n--) play.next()
    return { play, run: play.run, was: spot(play.run), look: { pet: { stage: g.stage, mood: 'happy' as const, variant: g.variant, beta: false }, hat: g.hat } }
  })
  const marks = new Map<number, Mark>()
  const seen = new Set<number>()
  for (const r of [...b.top, ...b.ghosts, ...(b.me ? [b.me] : [])]) {
    if (seen.has(r.rank)) continue
    seen.add(r.rank)
    const at = flagBlock(level, r.x)
    const m = marks.get(at) ?? { x: r.x, color: FLAG_THEIRS, names: [], yours: false, passed: false }
    // Several runs ending on one block share a flag; it's passed when the furthest is.
    marks.set(at, r.you ? { ...m, x: Math.max(m.x, r.x), color: FLAG_YOURS, yours: true } : { ...m, x: Math.max(m.x, r.x), names: [...m.names, r.name] })
  }
  return { ghosts, marks: [...marks.values()] }
}

const markText = (m: Mark) => {
  const [first] = m.names
  if (!first) return 'Your best'
  const more = m.names.length - 1 + Number(m.yours)
  return more > 0 ? `${first} +${more}` : first
}

const bestKey = (slug: string) => `run:best2:${slug}`
function readBest(slug: string): number {
  try {
    const n = Number(localStorage.getItem(bestKey(slug)))
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  } catch {
    return 0
  }
}

/** What `wanted` holds while the run of the day loads. No coin can be called this. */
const DAILY = '(daily)'

const candles = (n: number) => `${n} ${n === 1 ? 'candle' : 'candles'}`

/** Charts this browser read itself, kept as long as the server keeps its own. */
const own = new Map<string, { chart: Chart; at: number }>()
const OWN_MS = 10 * 60 * 1000

/** The server's chart, or this browser's own reading when the server couldn't get fresh prices. */
async function freshest(c: Chart & { slug: string }): Promise<Chart> {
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
  return (kind: 'jump' | 'acorn' | 'over' | 'pass' | 'hit') => {
    try {
      ctx ??= new AudioContext()
      void ctx.resume()
      const o = ctx.createOscillator()
      const v = ctx.createGain()
      const now = ctx.currentTime
      const [from, to, len] = kind === 'jump' ? [300, 520, 0.09] : kind === 'acorn' ? [780, 1170, 0.1] : kind === 'pass' ? [520, 1040, 0.18] : kind === 'hit' ? [190, 90, 0.16] : [260, 70, 0.35]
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
  const [board, setBoard] = useState<Board | null>(null)
  const boardRef = useRef<Board | null>(null)
  const [saving, setSaving] = useState<Saving>(null)
  /** What the last run did to the weekly bear. */
  const [hit, setHit] = useState<BearHit | null>(null)
  const [left, setLeft] = useState<string | null>(null)
  const field = useRef<Field>(EMPTY)
  const tape = useRef<Recorder>(recorder())
  /** Runs since the page opened: an answer about an older one is dropped. */
  const round = useRef(0)
  const soundOn = useRef(true)
  /** Kinds of crow already explained since the page opened. */
  const hinted = useRef(new Set<string>())
  const [play] = useState(makeSound)

  const show = useCallback((next: Chart, b: Board | null, top: number) => {
    run.current = startRun(next.level)
    boardRef.current = b
    field.current = fieldOf(next.level, b)
    round.current++
    setBoard(b)
    setChart(next)
    setBest(top)
    setPhase('ready')
    setResult(null)
    setSaving(null)
    setHit(null)
    setPaid(null)
    setScore({ candles: 0, acorns: 0 })
  }, [])

  const load = useCallback(
    async (slug: string) => {
      wanted.current = slug
      setFailed(false)
      try {
        const res = await fetch(`/api/run?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' })
        const body = await res.json()
        const good = res.ok && Array.isArray(body.level)
        const next: Chart | null = good ? await freshest(body) : null
        if (wanted.current !== slug) return
        if (!next) return setFailed(true)
        show(next, null, readBest(slug))
      } catch {
        if (wanted.current === slug) setFailed(true)
      }
    },
    [show],
  )

  const loadDaily = useCallback(
    async (vs: string | null = null) => {
      wanted.current = DAILY
      setFailed(false)
      try {
        const res = await fetch(`/api/run/daily${vs ? `?vs=${vs}` : ''}`, { cache: 'no-store' })
        const body = (await res.json()) as DailyView
        if (wanted.current !== DAILY) return
        if (!res.ok || !Array.isArray(body.level)) return void load('sborn')
        const { day, slug, ticker, level, hours, ...b } = body
        show({ day, slug, ticker, level, hours, real: true }, b, b.me?.candles ?? 0)
      } catch {
        if (wanted.current === DAILY) void load('sborn')
      }
    },
    [load, show],
  )

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const asked = query.get('c')?.toLowerCase()
    const vs = query.get('vs')
    const first = setTimeout(() => {
      if (asked && /^[a-z0-9-]{1,64}$/.test(asked)) void load(asked)
      else void loadDaily(vs && /^[a-f0-9]{16}$/.test(vs) ? vs : null)
    }, 0)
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
  }, [load, loadDaily])

  // The countdown, and the new chart at midnight unless a run is on.
  const day = chart?.day
  useEffect(() => {
    if (day === undefined) return
    const look = () => {
      const ms = dayEnds(day) - Date.now()
      if (ms > 0) setLeft(untilText(ms))
      else if (phase === 'ready') void loadDaily()
    }
    const first = setTimeout(look, 0)
    const t = setInterval(look, 20_000)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [day, phase, loadDaily])

  const begin = useCallback(() => {
    if (!chart) return
    if (chart.day !== undefined && Date.now() >= dayEnds(chart.day)) return void loadDaily()
    run.current = startRun(chart.level)
    field.current = fieldOf(chart.level, boardRef.current)
    tape.current = recorder()
    round.current++
    input.current = { press: false, held: false }
    setResult(null)
    setSaving(null)
    setHit(null)
    setPaid(null)
    setScore({ candles: 0, acorns: 0 })
    setPhase('running')
    canvasRef.current?.focus({ preventScroll: true })
  }, [chart, loadDaily])

  /** Sends a daily run to be played again and put on the board. */
  const save = useCallback(async (ofDay: number, log: number[]) => {
    const mine = round.current
    setSaving('sending')
    const send = () =>
      fetch('/api/run/daily', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: ofDay, log, rules: RULES }) })
    try {
      let res = await send().catch(() => null)
      if (!res || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 1200))
        res = await send()
      }
      const body = (await res.json()) as { error?: string; id?: string; board?: DailyBoard; bear?: BearHit }
      if (res.ok && body.board && boardRef.current) {
        const next: Board = {
          ...boardRef.current,
          ...body.board,
          id: body.id ?? boardRef.current.id,
          bear: body.bear ? { n: body.bear.n, hp: body.bear.hp, left: body.bear.left, down: body.bear.down } : boardRef.current.bear,
        }
        boardRef.current = next
        setBoard(next)
        setBest(next.me?.candles ?? 0)
      }
      if (round.current !== mine) return
      setHit(res.ok && body.bear && body.bear.hit > 0 ? body.bear : null)
      setSaving(res.ok ? 'saved' : body.error === 'too-many-pets' || body.error === 'day-over' || body.error === 'old-rules' ? body.error : 'failed')
    } catch {
      if (round.current === mine) setSaving('failed')
    }
  }, [])

  const finish = useCallback(
    (c: Chart, r: Run) => {
      const passed = candlesPassed(c.level, r.x)
      const daily = c.day !== undefined
      const before = daily ? (boardRef.current?.me?.candles ?? 0) : readBest(c.slug ?? '')
      const top = Math.max(before, passed)
      if (daily) void save(c.day!, tape.current.log)
      else
        try {
          localStorage.setItem(bestKey(c.slug ?? ''), String(top))
        } catch {}
      endedAt.current = performance.now()
      setBest(top)
      setResult({ candles: passed, acorns: r.acorns, how: r.over ?? 'bear', hits: r.hits, best: top, record: passed > before && before > 0 })
      setPhase('over')
      if (r.acorns === 0 || !c.slug) return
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
    [save],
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
    let cheer: { text: string; at: number } | null = null
    let was = run.current ? spot(run.current) : null
    let lapShown = run.current ? Math.floor(run.current.x / BLOCK_W / level.length) : 0
    let hitAt = -Infinity
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const r = run.current ?? (run.current = startRun(level))
      if (phase === 'running') {
        owed += dt
        while (owed >= STEP && !r.over) {
          owed -= STEP
          tape.current.note(input.current)
          was = spot(r)
          const event = step(level, r, input.current)
          for (const v of field.current.ghosts) {
            v.was = spot(v.run)
            v.play.next()
          }
          input.current.press = false
          if (soundOn.current && event && event !== 'land') play(event)
          if (event === 'acorn') puffs.push({ kind: 'spark', x: r.x, y: blockAt(level, Math.floor(r.x / BLOCK_W)).h + ACORN_Y, at: now })
          else if (event === 'hit') {
            hitAt = now
            puffs.push({ kind: 'feathers', x: r.x + 4, y: r.y + 10, at: now })
          } else if (event && event !== 'over') puffs.push({ kind: 'dust', x: r.x, y: r.y, at: now })
        }
        for (const m of field.current.marks) {
          if (m.passed || r.x <= m.x) continue
          m.passed = true
          cheer = { text: m.names.length ? `Passed ${markText({ ...m, yours: false })}` : 'Past your best', at: now }
          for (const dx of [-6, 6]) puffs.push({ kind: 'spark', x: r.x + dx, y: r.y + 20, at: now })
          if (soundOn.current) play('pass')
        }
        const at = Math.floor(r.x / BLOCK_W)
        const lap = Math.floor(at / level.length)
        if (lap > lapShown) {
          lapShown = lap
          cheer = { text: lapText(lap), at: now }
        }
        const crow = blockAt(level, at + CROW_AHEAD).crow
        if (crow && !hinted.current.has(crow)) {
          hinted.current.add(crow)
          cheer = { text: CROW_TEXT[crow], at: now }
        }
        const passed = candlesPassed(level, r.x)
        if (passed !== shown || r.acorns !== shownAcorns) {
          shown = passed
          shownAcorns = r.acorns
          setScore({ candles: passed, acorns: r.acorns })
        }
      }
      const under = blockAt(level, Math.floor((r.cam + 14 + bearAt(level, r) - BEAR_X) / BLOCK_W))
      if (!under.gap) bearY += (under.h - bearY) * Math.min(1, dt * 14)
      puffs = puffs.filter((p) => now - p.at < PUFF_MS)
      const k = r.over || phase !== 'running' ? 1 : owed / STEP
      const view = was ? between(was, r, k) : r
      const ghosts = field.current.ghosts.map((v) => ({ look: v.look, run: between(v.was, v.run, k) }))
      drawRun(g, width, level, view, look, bearY, puffs, phase === 'over' ? 0 : now, winter, { ghosts, flags: field.current.marks })
      screen.imageSmoothingEnabled = false
      if (phase === 'running' && r.over && !lostAt) lostAt = now
      const jolt = lostAt ? (1 - (now - lostAt) / SHAKE_MS) * 8 : now - hitAt < SHAKE_MS ? (1 - (now - hitAt) / SHAKE_MS) * 4 : 0
      const shake = calm ? 0 : Math.round(jolt) * (Math.floor(now / 40) % 2 ? 1 : -1)
      screen.drawImage(scene, shake, 0, width * SCALE, VIEW_H * SCALE)
      screen.font = LABEL_FONT
      screen.textAlign = 'center'
      screen.textBaseline = 'middle'
      const tag = (text: string, x: number, y: number, ink: string, paper: string) => {
        const w = Math.ceil(screen.measureText(text).width) + 14
        const cx = Math.round(x)
        screen.fillStyle = paper
        screen.fillRect(cx - w / 2, y - 10, w, 20)
        screen.fillStyle = ink
        screen.fillText(text, cx, y + 1)
      }
      for (const m of field.current.marks) {
        const i = flagBlock(level, m.x)
        const x = (i * BLOCK_W + BLOCK_W / 2 - Math.floor(r.cam)) * SCALE
        if (x < -80 || x > width * SCALE + 80) continue
        tag(markText(m), x, Math.max(12, (VIEW_H - blockAt(level, i).h - FLAG_H) * SCALE - 14), m.yours ? '#0a0a0a' : '#ffffff', m.yours ? FLAG_YOURS : '#2b1d14')
      }
      if (cheer && now - cheer.at < PASS_MS) tag(cheer.text, (width * SCALE) / 2, 26, '#ffffff', '#6b2fd9')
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
  const daily = chart?.day !== undefined
  /** The nearest run still ahead of you, in candles. */
  const ahead = daily
    ? [...(board?.top ?? []), ...(board?.ghosts ?? [])].filter((r) => !r.you && r.candles > score.candles).sort((a, b) => a.candles - b.candles)[0]
    : undefined
  const me = board?.me ?? null
  const rival = board?.rival
  const dare =
    rival === undefined || (rival && rival.name === me?.name)
      ? null
      : rival === null
        ? 'That run isn’t on today’s chart. Set the pace.'
        : me && me.candles > rival.candles
          ? `You’re ahead of ${rival.name}, who made it ${candles(rival.candles)}.`
          : `${rival.name} made it ${candles(rival.candles)} today. Go further.`
  const place = me && board ? `#${me.rank} of ${board.runners}` : ''
  const post = (text: string, query: string) =>
    `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(`https://solborn.xyz/run${query}`)}`
  const share = () => {
    if (!chart || !result) return '#'
    if (daily) {
      const turn = 'same chart for everyone until midnight UTC, your turn'
      return me && board
        ? post(`my pet made it ${candles(me.candles)} into today's chart. ${place} so far\n\n${turn}`, board.id ? `?vs=${board.id}` : '')
        : post(`my pet made it ${candles(result.candles)} into today's chart\n\n${turn}`, '')
    }
    const where = chart.real ? 'real chart' : 'practice hills'
    return post(`my pet outran the bear for ${candles(result.candles)} on $${chart.ticker}'s ${where}\n\nbeat that`, `?c=${chart.slug}`)
  }

  return (
    <>
      <section className="pb-6 pt-[clamp(28px,4vw,56px)]">
        <h1 className="text-[clamp(40px,8vw,104px)] font-black uppercase leading-[0.9] tracking-[-0.05em]">Run the chart</h1>
        <p className="mt-4 max-w-[640px] text-[clamp(16px,1.5vw,20px)] leading-snug text-soft">
          One chart a day, the same for everyone. Every candle is a step, every quiet stretch is a hole, and there’s a bear behind you.{' '}
          <span className="pointer-coarse:hidden">Space to jump, hold it to jump higher, press again in the air.</span>
          <span className="hidden pointer-coarse:inline">Tap to jump, hold to jump higher, tap again in the air.</span>
        </p>
      </section>

      {dare && phase !== 'over' && <p className="m-0 mb-4 inline-block bg-accent px-3 py-1.5 text-base font-bold text-white">{dare}</p>}

      <div className="relative w-full max-w-[960px]">
        <div className="flex items-baseline justify-between gap-4 pb-2 text-base">
          <span className="font-bold">
            {chart ? `$${chart.ticker}` : ' '}
            <span className="font-normal text-muted">
              {daily && ' · run of the day'}
              {chart && !daily && (chart.real ? ` · ${chart.hours} ${chart.hours === 1 ? 'hour' : 'hours'} of trading` : ' · practice hills')}
            </span>
          </span>
          <span className="text-right tabular-nums">
            {ahead && phase === 'running' && (
              <span className="mr-3 text-muted max-sm:hidden">
                {ahead.name} fell at {ahead.candles}
              </span>
            )}
            <span className="font-bold text-accent-ink">{score.candles}</span>
            {!daily && phase !== 'over' && lap > 0 && <span className="text-muted">/{lap * Math.max(1, Math.ceil(score.candles / lap))}</span>}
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
            className="block w-full cursor-pointer touch-none select-none border-[1.5px] border-ink bg-[#DCF0F8] [-webkit-touch-callout:none] [image-rendering:pixelated] focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-ink"
            style={{ aspectRatio: `${width} / ${VIEW_H}` }}
          />
          {phase === 'ready' && chart && (
            <button type="button" onClick={begin} className={`${accentButton} absolute left-1/2 top-[30%] min-h-[52px] max-sm:top-[14%] -translate-x-1/2 px-8 text-lg`}>
              Run
            </button>
          )}
          {phase === 'over' && result && chart && (
            <div className="absolute left-1/2 top-1/2 w-[min(320px,86%)] -translate-x-1/2 -translate-y-1/2 border-[1.5px] border-ink bg-page p-4 text-center">
              <p className="m-0 text-sm text-muted">{result.how === 'gap' ? 'You fell where nobody traded.' : result.hits > 0 ? `The bear got you. ${result.hits} ${result.hits === 1 ? 'crow' : 'crows'} slowed you down.` : 'The bear got you.'}</p>
              <p className="m-0 mt-1 text-[clamp(26px,3vw,36px)] font-black leading-none tracking-[-0.03em]">{candles(result.candles)}</p>
              <p className="m-0 mt-1.5 text-sm" role="status">
                {!daily
                  ? result.record
                    ? 'Your new best.'
                    : `Your best is ${result.best}.`
                  : saving === 'sending'
                    ? 'Checking your run…'
                    : saving === 'saved' && me
                      ? me.candles > result.candles
                        ? `Your best today is ${me.candles}, ${place}.`
                        : `${place} today.`
                      : saving === 'too-many-pets'
                        ? 'Not on the board: three pets from your network already are.'
                        : saving === 'day-over'
                          ? 'The day ended while you ran. There’s a new chart.'
                          : saving === 'old-rules'
                            ? 'The rules changed while this page was open. Reload it and run again.'
                          : 'This run couldn’t be saved.'}
              </p>
              {daily && saving === 'saved' && board?.next && (
                <p className="m-0 mt-0.5 text-sm text-muted">
                  {board.next.candles === me?.candles
                    ? `One more candle passes ${board.next.name}.`
                    : `Next up: ${board.next.name}, ${candles(board.next.candles)}.`}
                </p>
              )}
              {daily && hit && (
                <p className="m-0 mt-2 border-t border-line pt-2 text-sm font-bold">
                  {hit.felled ? 'Your run finished the village bear. ' : `−${hit.hit} off the village bear. ${hit.left} to go. `}
                  <Link href="/village/bear" className="whitespace-nowrap underline underline-offset-4">
                    {hit.felled ? 'Take your ears' : 'See it'}
                  </Link>
                </p>
              )}
              <div className="mt-3 flex justify-center gap-2">
                <button type="button" className={accentButton} onClick={begin}>
                  Again
                </button>
                <a className={`${outlineButton} no-underline`} href={share()} target="_blank" rel="noopener noreferrer">
                  {daily ? 'Challenge on X' : 'Post on X'}
                </a>
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-3 text-sm text-muted">
          <span role="status" aria-live="polite">
            {failed
              ? 'Couldn’t load that chart. Pick another one or try again.'
              : (paid ??
                (chart && !chart.real
                  ? chart.why === 'busy'
                    ? `Couldn’t read $${chart.ticker}’s prices just now, so these hills are made up. Try again in a minute.`
                    : `$${chart.ticker} has too few trades for a real chart yet, so these hills are made up.`
                  : daily
                    ? `${left ? `New chart in ${left}.` : ''}`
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

      {daily && board && (
        <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pt-8">
          <h2 className="flex-[1_1_200px] text-sm font-medium text-muted">(Today’s board)</h2>
          <div className="min-w-0 flex-[999_1_560px]">
            {board.top.length === 0 ? (
              <p className="m-0 text-lg">Nobody has run today’s chart yet.</p>
            ) : (
              <ol className="m-0 flex max-w-[720px] list-none flex-col p-0">
                {board.top.map((r) => (
                  <Row key={r.rank} r={r} />
                ))}
                {me && me.rank > board.top.length && <Row r={me} />}
              </ol>
            )}
            <p className="m-0 mt-4 text-sm text-muted">
              {board.runners > 0 && `${board.runners} ${board.runners === 1 ? 'pet' : 'pets'} ran today. `}
              {board.yesterday && `Yesterday ${board.yesterday.name} went furthest: ${candles(board.yesterday.candles)}.`}
            </p>
          </div>
        </section>
      )}

      {daily && board?.bear && <BearLine bear={board.bear} />}

      {coins.length > 1 && (
        <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pt-8">
          <h2 className="flex-[1_1_200px] text-sm font-medium text-muted">(Other charts)</h2>
          <div className="flex min-w-0 flex-[999_1_560px] flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={daily}
              disabled={phase === 'running'}
              className={pillButton + (daily ? ' !bg-ink !text-page' : '')}
              onClick={() => void loadDaily()}
            >
              Run of the day
            </button>
            {coins.slice(0, LISTED).map((c) => (
              <button
                key={c.slug}
                type="button"
                aria-pressed={!daily && chart?.slug === c.slug}
                disabled={phase === 'running'}
                className={pillButton + (!daily && chart?.slug === c.slug ? ' !bg-ink !text-page' : '')}
                onClick={() => void load(c.slug)}
              >
                ${c.ticker}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pb-20 pt-8">
        <h2 className="flex-[1_1_200px] text-sm font-medium text-muted">(Rules)</h2>
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 text-lg leading-snug [&>p]:max-w-[720px]">
          <p className="m-0">Purple candles closed higher, dark ones closed lower. A pole on top is a price that didn’t hold: jump over it.</p>
          <p className="m-0">
            Crows fly at you: jump the low ones, stay down under the high ones. Every crow and every step you run into costs you ground, and an acorn wins some back.
          </p>
          <p className="m-0">
            After the last candle the chart starts again, with wider holes, more crows and the bear closer behind you. It never stops getting faster.
          </p>
          <p className="m-0">
            Pale pets are real runs other players made on today’s chart, and a flag stands where each one ended. Pass the flag and you’re ahead of them.
          </p>
          <p className="m-0">
            Acorns sit on the busiest candles. Each chart pays up to {RUN_ACORNS} a day, and they buy hats in the{' '}
            <Link href="/village" className="underline underline-offset-4">
              village
            </Link>
            .
          </p>
          <p className="m-0 text-sm text-muted">
            Today’s chart is made from trades on Solana, and the server plays every run again before it goes on the board. Other charts use prices from{' '}
            <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              GeckoTerminal
            </a>
            , refreshed every ten minutes, and keep your best in this browser. Every chart is evened out so there is always a way through. It’s a game, not advice.
          </p>
        </div>
      </section>
    </>
  )
}

function BearLine({ bear }: { bear: BearBrief }) {
  return (
    <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pt-8">
      <h2 className="flex-[1_1_200px] text-sm font-medium text-muted">(The village bear)</h2>
      <div className="min-w-0 flex-[999_1_560px]">
        <p className="m-0 max-w-[720px] text-lg leading-snug">
          {bear.down
            ? `The village beat bear ${bear.n}. The next one walks in on Monday. `
            : `Bear ${bear.n} has ${bear.left} of ${bear.hp} health left. Every candle of your best run today takes one off, and if it falls this week everyone who hit it gets bear ears. `}
          <Link href="/village/bear" className="underline underline-offset-4">
            See the bear
          </Link>
        </p>
        {!bear.down && (
          <div className="mt-4 h-3 max-w-[720px] border-[1.5px] border-ink" aria-hidden>
            <div className="h-full bg-danger" style={{ width: `${(bear.left / bear.hp) * 100}%` }} />
          </div>
        )}
      </div>
    </section>
  )
}

function Row({ r }: { r: Runner }) {
  return (
    <li className={`flex items-center justify-between gap-6 border-b border-line py-2.5 text-lg ${r.you ? 'font-bold' : ''}`}>
      <span className="flex min-w-0 items-center gap-3">
        <span className="w-6 shrink-0 tabular-nums text-muted">{r.rank}</span>
        <span className="-mb-1 -mt-3 h-14 w-14 shrink-0">
          <PetSprite stage={r.stage} mood="happy" variant={r.variant} frame={0} hat={r.hat} />
        </span>
        <span className="truncate">
          {r.name}
          {r.you && <span className="text-accent-ink"> (you)</span>}
        </span>
      </span>
      <span className="shrink-0 tabular-nums">
        {r.candles}
        <span className="max-sm:hidden"> {r.candles === 1 ? 'candle' : 'candles'}</span>
      </span>
    </li>
  )
}
