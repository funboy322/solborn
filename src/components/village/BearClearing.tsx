'use client'

/**
 * The weekly bear's page: the bear in its clearing with the pets that hit it
 * around it, its health, who took how much, and the ears for those who beat it.
 * Everything here comes from runs the server checked; this only shows it.
 */

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accentButton, outlineButton } from '@/components/kit/styles'
import { PetSprite } from '@/components/pet/PetBits'
import { isHolidays } from '@/lib/holidays'
import {
  BEAR_ACORNS,
  HIT_CAP,
  bearPost,
  leavesIn,
  weekEnds,
  type BearView,
  type Hitter,
} from '@/lib/village/bear'
import type { BearPose } from '@/lib/village/bear-art'
import * as D from './draw'
import { bear as drawBear } from './draw-bear'

const W = 320
const H = 146
const SCALE = 2
const GROUND = 112
/** Where the pets stand, best hitter first. */
const SPOTS = [
  [98, 116], [222, 116], [74, 106], [246, 106], [84, 128], [236, 128], [50, 116], [270, 116], [58, 132], [262, 132],
] as const

const HURT_MS = 1400
const label = 'text-sm font-medium text-muted'
const seenKey = (week: number) => `bear:seen:${week}`

export function BearClearing() {
  const [view, setView] = useState<BearView | null>(null)
  const [failed, setFailed] = useState(false)
  /** Health on the bar: it drops from what this browser saw last. */
  const [shown, setShown] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [taking, setTaking] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hurtUntil = useRef(0)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/village/bear', { cache: 'no-store' })
      if (!res.ok) throw new Error('bear')
      const v = (await res.json()) as BearView
      let seen = v.left
      try {
        const kept = Number(localStorage.getItem(seenKey(v.week)) ?? v.left)
        if (kept > v.left && kept <= v.hp) seen = kept
        localStorage.setItem(seenKey(v.week), String(v.left))
      } catch {}
      setNow(Date.now())
      setView(v)
      setFailed(false)
      if (seen > v.left) {
        setShown(seen)
        setTimeout(() => {
          hurtUntil.current = performance.now() + HURT_MS
          setShown(v.left)
        }, 700)
      } else setShown(v.left)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
    const t = setInterval(() => !document.hidden && void load(), 60_000)
    return () => clearInterval(t)
  }, [load])

  const down = view?.down ?? false
  const top = view?.top
  useEffect(() => {
    const canvas = canvasRef.current
    const screen = canvas?.getContext('2d')
    if (!canvas || !screen || !top) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const festive = isHolidays(Date.now())
    const scene = document.createElement('canvas')
    scene.width = W
    scene.height = H
    const g = scene.getContext('2d')!
    // The ground never moves, so it is drawn once.
    const ground = document.createElement('canvas')
    ground.width = W
    ground.height = H
    D.setWinter(festive)
    const b = ground.getContext('2d')!
    D.grass(b, W, 'growing', 41, H)
    D.flowers(b, W, 9, 26, 52, H - 58)
    b.fillStyle = D.pathColor()
    b.beginPath()
    b.ellipse(W / 2, GROUND + 4, 134, 26, 0, 0, Math.PI * 2)
    b.fill()
    for (const [x, y, r] of [[14, 36, 13], [44, 26, 11], [78, 32, 12], [112, 22, 10], [146, 26, 11], [182, 24, 12], [214, 30, 10], [248, 24, 12], [282, 34, 11], [308, 28, 13], [10, 78, 12], [312, 82, 12]] as const) D.tree(b, x, y, r)

    let raf = 0
    const paint = (ms: number) => {
      const clock = still ? 0 : ms
      const beat = Math.floor(clock / 550)
      const hurt = ms < hurtUntil.current
      const roaring = !still && clock % 6500 < 1100
      const pose: BearPose = down && !hurt ? 'asleep' : hurt ? 'hurt' : roaring ? 'roar' : 'stand'
      const shake = hurt && !still ? Math.round(Math.sin(ms / 28) * 2) : 0
      g.drawImage(ground, 0, 0)
      drawBear(g, pose, W / 2 + shake, GROUND, (beat % 2) as 0 | 1)
      const row = top.map((h, i) => ({ h, x: SPOTS[i][0], y: SPOTS[i][1], i })).sort((p, q) => p.y - q.y)
      for (const { h, x, y, i } of row) {
        const hop = down && !still && (beat + i) % 2 ? 3 : 0
        const crown = D.pet(g, { stage: h.stage, mood: 'happy', variant: h.variant, beta: false }, x, y - hop, ((beat + i) % 2) as 0 | 1)
        const hat = h.hat ? D.HAT_ART[h.hat] : null
        if (hat) D.art(g, hat, x, crown + 2)
      }
      screen.imageSmoothingEnabled = false
      screen.drawImage(scene, 0, 0, W * SCALE, H * SCALE)
      if (festive) D.snow(screen, W * SCALE, H * SCALE, clock, 3)
      if (down) D.confetti(screen, W * SCALE, H * SCALE, clock)
      raf = requestAnimationFrame(paint)
    }
    raf = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(raf)
  }, [top, down])

  async function take() {
    if (!view?.reward || taking) return
    setTaking(true)
    setNote(null)
    try {
      const res = await fetch('/api/village/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bear', week: view.reward }),
      })
      const body = (await res.json()) as { error?: string }
      if (res.ok) setNote(`Your pet is wearing bear ears. +${BEAR_ACORNS} acorns.`)
      else setNote(body.error === 'busy' || body.error === 'rate-limited' ? 'One moment, then try again.' : 'Couldn’t hand over the ears. Try again.')
      if (res.ok || body.error === 'no-reward') await load()
    } catch {
      setNote('Couldn’t hand over the ears. Try again.')
    } finally {
      setTaking(false)
    }
  }

  const share = view && `https://x.com/intent/post?text=${encodeURIComponent(bearPost(view))}&url=${encodeURIComponent('https://solborn.xyz/village/bear')}`

  return (
    <>
      <section className="pb-10 pt-[clamp(48px,7vw,96px)]">
        <p className="mb-3 text-sm text-muted">(Village)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          {view ? `Bear ${view.n}` : 'The bear'}
        </h1>
        <p className="mt-6 max-w-[640px] text-lg leading-snug text-soft">
          {down && view
            ? `The village beat it${view.downBy ? `, and ${view.downBy} finished the job` : ''}. The next bear walks in on Monday, and it’s stronger.`
            : 'It’s in the village until Sunday midnight UTC. Every candle your pet survives on the run of the day takes one off its health.'}
        </p>
      </section>

      {failed && !view && <p className="pb-10 text-lg">Couldn’t find the bear right now. Try again in a minute.</p>}

      <div className="max-w-[960px]">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="m-0 text-[clamp(26px,3vw,40px)] font-black leading-none tracking-[-0.03em] tabular-nums">
            {view ? (down ? 'Beaten' : `${view.left} of ${view.hp} health`) : 'Looking for the bear…'}
          </p>
          {view && !down && <p className="m-0 text-muted">Leaves in {leavesIn(weekEnds(view.week) - now)}</p>}
        </div>
        <div
          role="meter"
          aria-label="Bear health"
          aria-valuemin={0}
          aria-valuemax={view?.hp ?? 0}
          aria-valuenow={view?.left ?? 0}
          className="h-5 border-[1.5px] border-ink bg-page"
        >
          <div
            className="h-full bg-danger transition-[width] duration-1000 ease-out motion-reduce:transition-none"
            style={{ width: view ? `${((shown ?? view.left) / view.hp) * 100}%` : 0 }}
          />
        </div>
        <canvas
          ref={canvasRef}
          width={W * SCALE}
          height={H * SCALE}
          role="img"
          aria-label={
            view
              ? `${down ? 'The bear asleep' : 'The bear'} in its clearing with ${view.top.length} ${view.top.length === 1 ? 'pet' : 'pets'} around it`
              : 'The bear’s clearing'
          }
          className="block w-full border-[1.5px] border-t-0 border-ink [image-rendering:pixelated]"
          style={{ aspectRatio: `${W} / ${H}` }}
        />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {view?.reward && (
          <button type="button" className={accentButton} disabled={taking} onClick={() => void take()}>
            {taking ? 'One moment…' : 'Take your bear ears'}
          </button>
        )}
        {!down && (
          <Link href="/run" className={`${view?.reward ? outlineButton : accentButton} no-underline`}>
            Run to hit it
          </Link>
        )}
        {share && (
          <a href={share} target="_blank" rel="noopener noreferrer" className={`${outlineButton} no-underline`}>
            Post on X
          </a>
        )}
        <Link href="/village" className={`${outlineButton} no-underline`}>
          Back to the village
        </Link>
      </div>
      <p role="status" className="mt-3 min-h-6 text-sm text-muted">
        {note ??
          (view?.reward && view.reward !== view.week
            ? 'You helped beat last week’s bear. Its ears are still waiting for you.'
            : view?.me
              ? `You took ${view.me.hit} off it this week.${view.taken ? ' Your bear ears are in the village shop.' : ''}`
              : '')}
      </p>

      <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pt-8">
        <h2 className={`flex-[1_1_200px] ${label}`}>(Who hit it)</h2>
        <div className="min-w-0 flex-[999_1_560px]">
          {view && view.top.length === 0 ? (
            <p className="m-0 text-lg">Nobody has hit it yet.</p>
          ) : (
            <ol className="m-0 flex max-w-[720px] list-none flex-col p-0">
              {view?.top.map((h, i) => <Row key={i} h={h} />)}
              {view?.me && !view.top.some((h) => h.you) && <Row h={view.me} />}
            </ol>
          )}
          {view && view.hitters > view.top.length && <p className="m-0 mt-4 text-sm text-muted">{view.hitters} pets hit it this week.</p>}
          {view?.last && (
            <p className="m-0 mt-4 text-sm text-muted">
              {view.last.down
                ? `Last week the village beat bear ${view.last.n}, ${view.last.hp} health.`
                : `Last week bear ${view.last.n} got away with ${view.last.left} of ${view.last.hp} health.`}
            </p>
          )}
        </div>
      </section>

      <section className="mt-10 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pb-20 pt-8">
        <h2 className={`flex-[1_1_200px] ${label}`}>(Rules)</h2>
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 text-lg leading-snug [&>p]:max-w-[720px]">
          <p className="m-0">
            Your best run of the day is your hit. Go from 20 candles to 35 and the bear loses 15 more. One pet can take off {HIT_CAP} a day.
          </p>
          <p className="m-0">
            Beat it before the week ends and everyone who hit it gets bear ears and {BEAR_ACORNS} acorns. The shop doesn’t sell the ears.
          </p>
          <p className="m-0">If it gets away, you lose nothing and the next bear is a third weaker. After a beaten bear comes a stronger one.</p>
          <p className="m-0 text-sm text-muted">
            The server plays every run again before it counts. Money can’t hurt the bear: buying or holding a coin does nothing to it.
          </p>
        </div>
      </section>
    </>
  )
}

function Row({ h }: { h: Hitter }) {
  return (
    <li className={`flex items-center justify-between gap-6 border-b border-line py-2.5 text-lg ${h.you ? 'font-bold' : ''}`}>
      <span className="flex min-w-0 items-center gap-3">
        <span className="block h-10 w-10 shrink-0">
          <PetSprite stage={h.stage} mood="happy" variant={h.variant} frame={0} hat={h.hat} />
        </span>
        <span className="truncate">
          {h.name}
          {h.you && <span className="text-accent-ink"> (you)</span>}
        </span>
      </span>
      <span className="shrink-0 tabular-nums">−{h.hit}</span>
    </li>
  )
}
