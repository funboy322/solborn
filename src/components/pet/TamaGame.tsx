'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import type { PetMood, PetStage } from '@/lib/pet/sprite'
import { COIN_SNACKS_PER_DAY, GAME_SNACK_SCORE, GAME_SNACKS_PER_DAY, RACE_SNACKS } from '@/lib/pet/tama'
import { outlineButton, accentButton } from '@/components/kit/styles'
import { Hearts, PetScreen } from './PetBits'
import { CandleGame } from './CandleGame'

interface PetView {
  publicId: string
  name: string
  stage: PetStage
  variant: number
  stageText: string
  mood: PetMood
  moodText: string
  hearts: { food: number; joy: number; energy: number }
  asleep: boolean
  sleepUntil: number
  snacks: number
  streak: number
  careDays: number
  gift: number
  gameSnacksLeft: number
  coinSnacksLeft: number
  racesWon: number
}

const ERRORS: Record<string, string> = {
  asleep: 'It’s asleep. Wake it first.',
  'no-snacks': 'No snacks left. Earn some below.',
  full: 'It’s full. Try again later.',
  'too-tired': 'Too tired to play. Let it sleep first.',
  awake: 'It’s already awake.',
  rested: 'It isn’t tired yet.',
  'rate-limited': 'Slow down a little. Try again in a minute.',
}

const rowClass = 'flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-[22px]'
const sectionLabel = 'text-sm font-medium text-[#555555]'

function minutesLeft(until: number): number {
  return Math.max(1, Math.ceil((until - Date.now()) / 60_000))
}

export function TamaGame() {
  const [pet, setPet] = useState<PetView | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [cheer, setCheer] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/tama', { cache: 'no-store' })
      const body = await res.json()
      if (!res.ok || !body.pet) return setFailed(true)
      setPet(body.pet)
      if (body.pet.gift > 0)
        setNote(`Daily gift: ${body.pet.gift} snacks. ${body.pet.streak > 1 ? `Day ${body.pet.streak} in a row.` : 'Come back tomorrow for more.'}`)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    // Initial load plus a refresh each minute, so the needs drain on screen.
    const first = setTimeout(() => void load(), 0)
    const t = setInterval(() => void load(), 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [load])

  async function send(action: 'feed' | 'sleep' | 'wake' | 'game', score?: number) {
    setBusy(true)
    setNote(null)
    try {
      const res = await fetch('/api/tama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, score }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.pet) {
        setNote(ERRORS[body?.error] ?? 'Something went wrong. Try again.')
        return
      }
      setPet(body.pet)
      if (action === 'feed') {
        setCheer(true)
        setTimeout(() => setCheer(false), 1200)
        setNote('Yum.')
      }
      if (action === 'game')
        setNote(
          body.earned
            ? `${score} candles. That earned a snack.`
            : score !== undefined && score >= GAME_SNACK_SCORE
              ? `${score} candles. No more snacks from games today, but it had fun.`
              : `${score} candles. Catch ${GAME_SNACK_SCORE} for a snack.`,
        )
    } catch {
      setNote('Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (failed) return <p className="pb-20 text-lg">The pet is offline right now. Try again later.</p>
  if (!pet) return <p className="pb-20 text-lg text-[#555555]">Waking your pet…</p>

  const canPlay = !pet.asleep && pet.hearts.energy > 0

  return (
    <>
      <section className="pb-[clamp(48px,6vw,80px)] pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">(Your pet)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">{pet.name}</h1>

        <div className="mt-10 flex flex-wrap items-start gap-x-12 gap-y-8">
          {playing ? (
            <CandleGame
              stage={pet.stage}
              variant={pet.variant}
              onDone={(score) => {
                setPlaying(false)
                void send('game', score)
              }}
            />
          ) : (
            <PetScreen
              stage={pet.stage}
              mood={cheer ? 'happy' : pet.mood}
              variant={pet.variant}
              cheer={cheer}
              label={`${pet.name}. ${pet.stageText}. ${pet.moodText}`}
              className="w-[clamp(260px,30vw,360px)]"
            />
          )}

          <div className="min-w-[260px] flex-1">
            <p className="text-[clamp(20px,2vw,26px)] font-bold tracking-[-0.01em]">{pet.stageText}</p>
            <p className="mt-1 text-lg text-[#3A3A3A]">
              {pet.asleep ? `Sleeping. Wakes in ${minutesLeft(pet.sleepUntil)} min.` : pet.moodText}
            </p>
            <dl className="mt-6 flex flex-col gap-3">
              <Hearts label="Food" n={pet.hearts.food} />
              <Hearts label="Joy" n={pet.hearts.joy} />
              <Hearts label="Energy" n={pet.hearts.energy} />
            </dl>
            <p className="mt-6 text-base">
              <span className="text-[clamp(26px,3vw,36px)] font-extrabold tracking-[-0.03em]">{pet.snacks}</span>{' '}
              {pet.snacks === 1 ? 'snack' : 'snacks'}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" className={accentButton} disabled={busy || playing || pet.asleep} onClick={() => void send('feed')}>
                Feed
              </button>
              <button type="button" className={outlineButton} disabled={busy || playing || !canPlay} onClick={() => setPlaying(true)}>
                Play Candles
              </button>
              {pet.asleep ? (
                <button type="button" className={outlineButton} disabled={busy} onClick={() => void send('wake')}>
                  Wake up
                </button>
              ) : (
                <button type="button" className={outlineButton} disabled={busy || playing} onClick={() => void send('sleep')}>
                  Put to bed
                </button>
              )}
            </div>
            <p className="mt-4 min-h-[1.5em] text-sm text-[#555555]" aria-live="polite">
              {note}
            </p>
          </div>
        </div>
      </section>

      <section className="border-t-[1.5px] border-[#0A0A0A] pb-20 pt-10">
        <div className="mb-4 flex flex-wrap justify-between gap-x-8 gap-y-3">
          <h2 className={sectionLabel}>(Snacks)</h2>
          <p className="m-0 max-w-[360px] text-sm leading-snug">One snack fills a quarter of its food. Every source has a daily limit.</p>
        </div>
        <ul className="flex flex-col">
          <li className={rowClass}>
            <h3 className="text-[clamp(24px,3vw,40px)] font-extrabold tracking-[-0.03em]">Daily gift</h3>
            <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">
              2 snacks every day you open this page, 3 from a 7-day streak. You’re on day {pet.streak}.
            </p>
          </li>
          <li className={rowClass}>
            <h3 className="text-[clamp(24px,3vw,40px)] font-extrabold tracking-[-0.03em]">
              <Link href="/race" className="no-underline">Race</Link>
            </h3>
            <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">
              {RACE_SNACKS} snacks for every race you win or tie. <Link href="/race" className="underline underline-offset-4">Make a call</Link>.
            </p>
          </li>
          <li className={rowClass}>
            <h3 className="text-[clamp(24px,3vw,40px)] font-extrabold tracking-[-0.03em]">
              <Link href="/discover" className="no-underline">Pet a coin</Link>
            </h3>
            <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">
              1 snack for the first pat of each coin a day, up to {COIN_SNACKS_PER_DAY}. {pet.coinSnacksLeft} left today.
            </p>
          </li>
          <li className={rowClass}>
            <h3 className="text-[clamp(24px,3vw,40px)] font-extrabold tracking-[-0.03em]">Candles</h3>
            <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">
              1 snack for catching {GAME_SNACK_SCORE} or more, up to {GAME_SNACKS_PER_DAY} a day. {pet.gameSnacksLeft} left today.
            </p>
          </li>
        </ul>
        <p className="mt-8 max-w-[640px] text-sm leading-snug text-[#555555]">
          It grows with days you feed it or play with it, plus races you win. It never dies: when it’s hungry or tired it
          just looks sad or falls asleep. It lives on a random id kept in this browser, the same one the race uses. Clear
          cookies and it’s gone.
        </p>
      </section>
    </>
  )
}
