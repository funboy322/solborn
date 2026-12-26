'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PetMood, PetStage } from '@/lib/pet/sprite'
import { COIN_SNACKS_PER_DAY, GAME_SNACK_SCORE, GAME_SNACKS_PER_DAY, RACE_SNACKS } from '@/lib/pet/tama'
import { outlineButton, accentButton } from '@/components/kit/styles'
import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { signPetSignIn } from '@/lib/pet/wallet-signin'
import { Hearts, PetScreen } from './PetBits'
import { CandleGame } from './CandleGame'
import { HouseEditor } from '@/components/village/HouseEditor'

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

/** A coin the signed-in wallet launched, as /api/tama/coins returns it. */
interface CoinView {
  slug: string
  name: string
  ticker: string
  stage: PetStage
  stageText: string
  variant: number
  beta: boolean
  launched: boolean
  mood: PetMood
  moodText: string
  hearts: { food: number; joy: number; energy: number }
  asleep: boolean
  sleepUntil: number
  careDays: number
}

interface Coins {
  wallet: string | null
  coins: CoinView[]
}

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

const ERRORS: Record<string, string> = {
  'not-yours': 'Only the wallet that created this coin can look after its pet.',
  'not-launched': 'It’s still an egg. It hatches when the coin launches.',
  'signed-out': 'Signed out. Sign in with your wallet again below.',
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
  const [coins, setCoins] = useState<Coins | null>(null)
  const [active, setActive] = useState<string>('me')
  const arrived = useRef(false)

  const loadCoins = useCallback(async () => {
    try {
      const res = await fetch('/api/tama/coins', { cache: 'no-store' })
      if (res.ok) setCoins(await res.json())
    } catch {
      // The coins section just stays hidden.
    }
  }, [])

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
    const first = setTimeout(() => {
      void load()
      void loadCoins()
    }, 0)
    const t = setInterval(() => {
      void load()
      void loadCoins()
    }, 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [load, loadCoins])

  // Coming from a coin page's "Made $X?" link: open that coin's tab when this
  // wallet is already signed in, else scroll down to the sign-in.
  useEffect(() => {
    if (arrived.current || !pet || !coins || window.location.hash !== '#your-coins') return
    arrived.current = true
    const wanted = new URLSearchParams(window.location.search).get('coin')
    const match = coins.coins.find((c) => c.slug === wanted)
    if (match) {
      setActive(match.slug)
      window.scrollTo({ top: 0 })
    } else {
      document.getElementById('your-coins')?.scrollIntoView()
    }
  }, [pet, coins])

  async function send(action: 'feed' | 'sleep' | 'wake' | 'game', score?: number) {
    setBusy(true)
    setNote(null)
    const slug = active === 'me' ? null : active
    try {
      const res = await fetch(slug ? '/api/tama/coins' : '/api/tama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(slug ? { slug, action, score } : { action, score }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !(slug ? body.coin : body.pet)) {
        setNote(ERRORS[body?.error] ?? 'Something went wrong. Try again.')
        if (body?.error === 'signed-out') void loadCoins()
        return
      }
      if (slug) {
        setCoins((c) => c && { ...c, coins: c.coins.map((x) => (x.slug === slug ? body.coin : x)) })
        setPet((p) => p && { ...p, snacks: body.snacks, gameSnacksLeft: body.gameSnacksLeft })
      } else {
        setPet(body.pet)
      }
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

  const myCoins = coins?.coins ?? []
  const coin = myCoins.find((c) => c.slug === active) ?? null
  // What the main panel shows: your own pet, or one of your coins' pets.
  const shown = coin
    ? { ...coin, title: `$${coin.ticker}`, label: `(Your coin’s pet · ${coin.name})` }
    : { ...pet, beta: false, launched: true, title: pet.name, label: '(Your pet)' }
  const canPlay = shown.launched && !shown.asleep && shown.hearts.energy > 0

  function pick(id: string) {
    if (playing) return
    setActive(id)
    setNote(null)
  }

  return (
    <>
      <section className="pb-[clamp(48px,6vw,80px)] pt-[clamp(56px,8vw,112px)]">
        {myCoins.length > 0 && (
          <div className="mb-8 flex flex-wrap gap-2" role="tablist" aria-label="Your pets">
            {[{ id: 'me', text: pet.name }, ...myCoins.map((c) => ({ id: c.slug, text: `$${c.ticker}` }))].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active === t.id}
                onClick={() => pick(t.id)}
                className={
                  'rounded-full border-[1.5px] border-[#0A0A0A] px-4 py-1.5 text-sm font-bold ' +
                  (active === t.id ? 'bg-[#0A0A0A] text-white' : 'bg-white text-[#0A0A0A] hover:bg-[#F2F2F2]')
                }
              >
                {t.text}
              </button>
            ))}
          </div>
        )}
        <p className="mb-3 text-sm text-[#555555]">{shown.label}</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">{shown.title}</h1>

        <div className="mt-10 flex flex-wrap items-start gap-x-12 gap-y-8">
          {playing ? (
            <CandleGame
              stage={shown.stage}
              variant={shown.variant}
              beta={shown.beta}
              onDone={(score) => {
                setPlaying(false)
                void send('game', score)
              }}
            />
          ) : (
            <PetScreen
              stage={shown.stage}
              mood={cheer ? 'happy' : shown.mood}
              variant={shown.variant}
              beta={shown.beta}
              cheer={cheer}
              label={`${shown.title}. ${shown.stageText}. ${shown.moodText}`}
              className="w-[clamp(260px,30vw,360px)]"
            />
          )}

          <div className="min-w-[260px] flex-1">
            <p className="text-[clamp(20px,2vw,26px)] font-bold tracking-[-0.01em]">{shown.stageText}</p>
            <p className="mt-1 text-lg text-[#3A3A3A]">
              {shown.asleep ? `Sleeping. Wakes in ${minutesLeft(shown.sleepUntil)} min.` : shown.moodText}
            </p>
            <dl className="mt-6 flex flex-col gap-3">
              <Hearts label="Food" n={shown.hearts.food} />
              <Hearts label="Joy" n={shown.hearts.joy} />
              <Hearts label="Energy" n={shown.hearts.energy} />
            </dl>
            <p className="mt-6 text-base">
              <span className="text-[clamp(26px,3vw,36px)] font-extrabold tracking-[-0.03em]">{pet.snacks}</span>{' '}
              {pet.snacks === 1 ? 'snack' : 'snacks'}
              {myCoins.length > 0 && <span className="text-[#555555]"> · shared by all your pets</span>}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" className={accentButton} disabled={busy || playing || !shown.launched || shown.asleep} onClick={() => void send('feed')}>
                Feed
              </button>
              <button type="button" className={outlineButton} disabled={busy || playing || !canPlay} onClick={() => setPlaying(true)}>
                Play Candles
              </button>
              {shown.asleep ? (
                <button type="button" className={outlineButton} disabled={busy} onClick={() => void send('wake')}>
                  Wake up
                </button>
              ) : (
                <button type="button" className={outlineButton} disabled={busy || playing || !shown.launched} onClick={() => void send('sleep')}>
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

      {coins && (
        <YourCoins
          coins={coins}
          onChange={() => {
            setActive('me')
            void loadCoins()
          }}
        />
      )}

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

/** Sign in with the wallet that launched your coins, to look after their pets above. */
function YourCoins({ coins, onChange }: { coins: Coins; onChange: () => void }) {
  const signer = useSolanaSigner()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  async function signIn() {
    setBusy(true)
    setNote(null)
    let signed
    try {
      const challenge = await fetch('/api/tama/coins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'challenge' }),
      })
      const { issuedAt } = (await challenge.json()) as { issuedAt?: number }
      if (!challenge.ok || typeof issuedAt !== 'number') throw new Error('no challenge')
      try {
        signed = await signPetSignIn(signer, issuedAt)
      } catch {
        setNote('The wallet didn’t sign. Nothing was sent.')
        return
      }
      const res = await fetch('/api/tama/coins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'signin', ...signed }),
      })
      if (!res.ok) {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error
        setNote(
          code === 'auth-expired'
            ? 'That took too long. Sign again.'
            : code === 'auth-invalid'
              ? 'Your wallet’s signature didn’t match this wallet. If it’s a Ledger or a multisig, try a regular wallet.'
              : 'Couldn’t sign you in. Try again in a minute.',
        )
        return
      }
      onChange()
    } catch {
      setNote('Couldn’t reach SolBorn. Try again in a minute.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    await fetch('/api/tama/coins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'signout' }),
    }).catch(() => {})
    onChange()
  }

  return (
    <section
      id="your-coins"
      className="flex scroll-mt-6 flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-16 pt-10"
    >
      <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>(Your coins)</h2>
      <div className="min-w-0 flex-[999_1_560px]">
        {!coins.wallet ? (
          <>
            <p className="max-w-[640px] text-lg leading-snug">
              Launched a coin here? Sign in with the wallet you launched it from, and its pet becomes yours to feed, play
              with and put to bed. Everyone else can only pet it. Launched somewhere else?{' '}
              <Link href="/bring" className="underline underline-offset-4">
                Bring your coin
              </Link>
              .
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {signer.connected ? (
                <button type="button" className={accentButton} disabled={busy} onClick={() => void signIn()}>
                  {busy ? 'Check your wallet…' : `Sign in as ${short(signer.walletAddress ?? '')}`}
                </button>
              ) : (
                <ConnectWallet />
              )}
            </div>
            <p className="mt-3 text-sm text-[#555555]">
              {note ?? 'Your wallet signs a short message. It’s free and moves nothing.'}
            </p>
          </>
        ) : (
          <>
            <p className="max-w-[640px] text-lg leading-snug">
              {coins.coins.length === 0 ? (
                <>
                  No coins from {short(coins.wallet)} here yet.{' '}
                  <Link href="/" className="underline underline-offset-4">
                    Launch one
                  </Link>{' '}
                  or{' '}
                  <Link href="/bring" className="underline underline-offset-4">
                    bring one from pump.fun
                  </Link>
                  , and its pet shows up here.
                </>
              ) : (
                <>
                  {coins.coins.length === 1 ? 'Your coin’s pet is' : `Your ${coins.coins.length} coins’ pets are`} in the
                  tabs above. Their size follows the curve; how happy they are is up to you. The coin page shows when you
                  last looked after it.
                </>
              )}
            </p>
            <p className="mt-3 text-sm text-[#555555]">
              Signed in as {short(coins.wallet)}.{' '}
              <button type="button" className="underline underline-offset-4" onClick={() => void signOut()}>
                Sign out
              </button>
            </p>
            {coins.coins.length > 0 && <HouseEditor coins={coins.coins} />}
          </>
        )}
      </div>
    </section>
  )
}
