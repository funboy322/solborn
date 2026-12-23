'use client'

import { useCallback, useEffect, useState } from 'react'
import { Section } from '@/components/kit/Section'
import Link from 'next/link'
import { accentButton, outlineButton } from '@/components/kit/styles'
import { formatSol } from '@/lib/coin-stats'
import { RACE_HOURS, scoreLine, type RacePick, type Side } from '@/lib/race'
import type { PlayerPet } from '@/lib/pet/player-pet'
import { Hearts, PetScreen, PetSprite } from '@/components/pet/PetBits'
import { petVariant } from '@/lib/pet/state'
import { playerPetStage } from '@/lib/pet/player-pet'

interface LiveCoin {
  mint: string
  symbol: string
  name: string
  progressPct: number | null
  marketCapSol: number | null
}

interface PairView {
  id: string
  a: LiveCoin
  b: LiveCoin
  picked: Side | null
}

type PickView = RacePick & { nowA?: number | null; nowB?: number | null }

interface RaceData {
  now: number
  round: { id: number; closesAt: number; pairs: PairView[] } | null
  picks: PickView[]
  me: { publicId: string; name: string; won: number; lost: number; tied: number; pet: PlayerPet }
  board: { publicId: string; name: string; won: number }[]
}

const ERRORS: Record<string, string> = {
  'race-closed': 'This round just closed. New pairs are up.',
  'race-unknown-pair': 'That pair is gone. New pairs are up.',
  'race-already-picked': 'You already called this one.',
  'race-read-failed': 'Couldn’t read the curves from Solana just now. Try again.',
  'race-too-many-players': 'Too many new players from your network today. Try again tomorrow.',
  'rate-limited': 'That’s a lot of calls. Give it a few minutes.',
  'race-unavailable': 'The race is offline right now. Try again later.',
}

function errorText(code: unknown): string {
  return (typeof code === 'string' && ERRORS[code]) || 'Something went wrong. Try again.'
}

function untilText(ms: number): string {
  if (ms <= 0) return 'now'
  const min = Math.ceil(ms / 60_000)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/** "+2.4", "−1.0", "0.0" — percentage points of the curve. */
function gain(from: number, to: number | null | undefined): string {
  if (to === null || to === undefined) return '…'
  const d = to - from
  const s = Math.abs(d).toFixed(1)
  return d > 0.04 ? `+${s}` : d < -0.04 ? `−${s}` : '0.0'
}

export function RaceGame() {
  const [data, setData] = useState<RaceData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [clockSkew, setClockSkew] = useState(0)
  const [, setTick] = useState(0)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/race', { cache: 'no-store' })
      const body = await res.json()
      if (!res.ok) throw new Error(body?.error)
      setData(body)
      setClockSkew(body.now - Date.now())
      setLoadError(null)
    } catch (e) {
      setLoadError(errorText(e instanceof Error ? e.message : null))
    }
  }, [])

  useEffect(() => {
    load()
    const refresh = setInterval(load, 60_000)
    const clock = setInterval(() => setTick((t) => t + 1), 30_000)
    return () => {
      clearInterval(refresh)
      clearInterval(clock)
    }
  }, [load])

  // A round that is still being built shows up a few seconds later.
  useEffect(() => {
    if (data && !data.round) {
      const t = setTimeout(load, 5_000)
      return () => clearTimeout(t)
    }
  }, [data, load])

  async function call(pairId: string, side: Side) {
    setBusy(`${pairId}:${side}`)
    setPickError(null)
    try {
      const res = await fetch('/api/race/pick', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pairId, side }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) setPickError(errorText(body?.error))
      await load()
    } finally {
      setBusy(null)
    }
  }

  const now = Date.now() + clockSkew

  if (!data) {
    return (
      <section className="border-t-[1.5px] border-[#0A0A0A] py-10">
        <p className="text-lg">{loadError ?? 'Reading pump.fun…'}</p>
      </section>
    )
  }

  const shareUrl = `https://solborn.xyz/race/u/${data.me.publicId}`
  const called = data.me.won + data.me.lost
  const shareText = called
    ? `I called ${data.me.won} of ${called} pump.fun races right and my pet is a ${data.me.pet.stageText.split(' · ')[0]}. Who goes further?`
    : 'Two pump.fun coins, 24 hours. Who goes further?'

  return (
    <>
      <Section
        title="(This round)"
        note={data.round ? `New pairs in ${untilText(data.round.closesAt - now)}. Call as many as you like, once each.` : undefined}
        error={pickError}
      >
        {!data.round ? (
          <p className="text-lg">Picking coins from pump.fun…</p>
        ) : data.round.pairs.length === 0 ? (
          <p className="text-lg">Nothing on pump.fun is fit to race right now. New pairs come in a few minutes.</p>
        ) : (
          <ul className="flex flex-col gap-10">
            {data.round.pairs.map((pair) => (
              <li key={pair.id} className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
                <CoinCard coin={pair.a} pair={pair} side="a" busy={busy} onCall={call} />
                <span aria-hidden className="self-center justify-self-center text-sm text-[#555555]">
                  or
                </span>
                <CoinCard coin={pair.b} pair={pair} side="b" busy={busy} onCall={call} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="(Your calls)" note={`Each race runs ${RACE_HOURS} hours from your call. Numbers are points of the curve gained or lost.`}>
        {data.picks.length === 0 ? (
          <p className="text-lg">No calls yet. Pick a coin above.</p>
        ) : (
          <ul className="flex flex-col">
            {data.picks.map((p) => (
              <CallRow key={p.pairId} pick={p} now={now} />
            ))}
          </ul>
        )}
      </Section>

      <Section title="(You)" note="Your pet hatches with your first call. Every race you win or tie earns it snacks. Feed it and play with it on its own page.">
        <div className="flex flex-wrap items-start gap-x-10 gap-y-8">
          <PetScreen
            stage={data.me.pet.stage}
            mood={data.me.pet.mood}
            variant={data.me.pet.variant}
            label={`${data.me.name}'s pet. ${data.me.pet.stageText}. ${data.me.pet.moodText}`}
          />
          <div className="min-w-[260px] flex-1">
            <p className="text-[clamp(28px,3.6vw,48px)] font-extrabold leading-none tracking-[-0.03em]">{data.me.name}</p>
            <p className="mt-4 text-[clamp(20px,2vw,26px)] font-bold tracking-[-0.01em]">{data.me.pet.stageText}</p>
            <p className="mt-1 text-lg text-[#3A3A3A]">{data.me.pet.moodText}</p>
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
              <Hearts label="Food" n={data.me.pet.fed} />
            </dl>
            <p className="mt-6 text-lg">
              {scoreLine(data.me)}
              {data.me.tied && data.me.won + data.me.lost ? ` · ${data.me.tied} tied` : ''}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className={accentButton} href="/pet">
                Feed and play
              </Link>
              <a
                className={outlineButton}
                href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noreferrer"
              >
                Post your pet on X
              </a>
            </div>
            <p className="mt-4 text-sm text-[#555555]">
              Your name and pet live on a random id kept in this browser. Clear cookies and they’re gone.
            </p>
          </div>
        </div>
      </Section>

      <Section title="(Board)" note="Most races called right.">
        {data.board.length === 0 ? (
          <p className="text-lg">Nobody has won a race yet. The first results land 24 hours after the first calls.</p>
        ) : (
          <ol className="flex flex-col">
            {data.board.map((row, i) => (
              <li
                key={row.publicId}
                className={`flex items-baseline justify-between gap-6 border-b border-[#DADADA] py-3 text-lg ${row.publicId === data.me.publicId ? 'font-bold' : ''}`}
              >
                <span>
                  <span className="mr-4 inline-block w-6 text-[#555555] tabular-nums">{i + 1}</span>
                  <span className="mr-3 inline-block h-8 w-8 align-middle">
                    <PetSprite stage={playerPetStage({ won: row.won, firstAt: 1 })} mood="calm" variant={petVariant(row.publicId)} frame={0} />
                  </span>
                  <a href={`/race/u/${row.publicId}`} className="no-underline hover:underline">
                    {row.name}
                  </a>
                </span>
                <span className="tabular-nums">{row.won}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  )
}

function CoinCard({
  coin,
  pair,
  side,
  busy,
  onCall,
}: {
  coin: LiveCoin
  pair: PairView
  side: Side
  busy: string | null
  onCall: (pairId: string, side: Side) => void
}) {
  const mine = pair.picked === side
  const other = pair.picked !== null && !mine
  const progress = coin.progressPct ?? 0
  return (
    <div
      className={`flex flex-col gap-4 border-[1.5px] p-5 ${mine ? 'border-[#1F4BFF]' : 'border-[#0A0A0A]'} ${other ? 'opacity-45' : ''}`}
    >
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[clamp(32px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em] [overflow-wrap:anywhere]">
          ${coin.symbol}
        </span>
        <a
          href={`https://pump.fun/coin/${coin.mint}`}
          target="_blank"
          rel="noreferrer"
          className="flex-none text-sm text-[#555555] underline underline-offset-4"
        >
          on pump.fun
        </a>
      </div>
      {coin.name.toUpperCase() !== coin.symbol.toUpperCase() && (
        <p className="text-base text-[#3A3A3A] [overflow-wrap:anywhere]">{coin.name}</p>
      )}
      <div>
        <div
          role="progressbar"
          aria-label={`$${coin.symbol} curve sold`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="h-2 bg-[#F2F2F2]"
        >
          <div className="h-full bg-[#1F4BFF]" style={{ width: `${Math.min(100, progress)}%` }} />
        </div>
        <p className="mt-2 text-sm text-[#555555]">
          {coin.progressPct === null ? 'Curve not read' : `${coin.progressPct.toFixed(1)}% of the curve sold`}
          {coin.marketCapSol !== null ? ` · ${formatSol(coin.marketCapSol)}` : ''}
        </p>
      </div>
      {pair.picked === null ? (
        <button
          type="button"
          className={outlineButton}
          disabled={busy !== null}
          onClick={() => onCall(pair.id, side)}
        >
          {busy === `${pair.id}:${side}` ? 'Reading the curves…' : `$${coin.symbol} goes further`}
        </button>
      ) : (
        <p className={`min-h-11 text-base font-bold ${mine ? 'text-[#1F4BFF]' : 'text-[#555555]'}`}>
          {mine ? 'Your call' : '\u00a0'}
        </p>
      )}
    </div>
  )
}

function CallRow({ pick, now }: { pick: PickView; now: number }) {
  const mine = pick.side === 'a' ? pick.a : pick.b
  const theirs = pick.side === 'a' ? pick.b : pick.a
  const [mineStart, theirStart] = pick.side === 'a' ? [pick.startA, pick.startB] : [pick.startB, pick.startA]
  const settled = Boolean(pick.outcome)
  const [mineEnd, theirEnd] = settled
    ? pick.side === 'a'
      ? [pick.endA, pick.endB]
      : [pick.endB, pick.endA]
    : pick.side === 'a'
      ? [pick.nowA, pick.nowB]
      : [pick.nowB, pick.nowA]
  const status = settled
    ? pick.outcome === 'won'
      ? 'Won'
      : pick.outcome === 'lost'
        ? 'Lost'
        : 'Tie'
    : pick.endsAt <= now
      ? 'Counting…'
      : `${untilText(pick.endsAt - now)} left`
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 border-b border-[#DADADA] py-4">
      <span className="text-lg">
        <strong>${mine.symbol}</strong>
        <span className="text-[#555555]"> over ${theirs.symbol}</span>
      </span>
      <span className="flex items-baseline gap-6 text-base tabular-nums">
        <span>
          {gain(mineStart, mineEnd)} <span className="text-[#555555]">vs</span> {gain(theirStart, theirEnd)}
        </span>
        <span
          className={`w-28 text-right font-bold ${pick.outcome === 'won' ? 'text-[#1F4BFF]' : pick.outcome === 'lost' ? 'text-[#0A0A0A]' : 'text-[#555555]'}`}
        >
          {status}
        </span>
      </span>
    </li>
  )
}
