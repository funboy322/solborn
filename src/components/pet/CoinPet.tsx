'use client'

import { useEffect, useRef, useState } from 'react'
import { outlineButton } from '@/components/kit/styles'
import type { PetMood, PetStage } from '@/lib/pet/sprite'
import { Hearts, PetScreen } from './PetBits'
import { joyHearts, fansLine } from '@/lib/pet/state'

export interface CoinPetProps {
  subdomain: string
  ticker: string
  stage: PetStage
  mood: PetMood
  variant: number
  fed: number
  stageText: string
  moodText: string
  /** Beta number when this is one of the first launched coins, else null. */
  beta?: number | null
  betaSlots?: number
  /** People who petted it today, and its place on today's board. */
  fans: number
  rank: number | null
  /** How recently its creator looked after it on /pet, or null. */
  careText?: string | null
  /** Show the creator a way to /pet, where they can feed and play with this pet. */
  creatorLink?: boolean
  /** Where the pet is on Solana, once its creator has taken it as an NFT. */
  nft?: string | null
}

/** The coin's pixel pet: animated, with Pet and Play buttons that count toward today's Joy. */
export function CoinPet({
  subdomain,
  ticker,
  stage,
  mood,
  variant,
  fed,
  fans: initialFans,
  rank: initialRank,
  stageText,
  moodText,
  beta = null,
  betaSlots = 50,
  careText = null,
  creatorLink = false,
  nft = null,
}: CoinPetProps) {
  const [fans, setFans] = useState({ fans: initialFans, rank: initialRank })
  const [cheer, setCheer] = useState(false)
  const [jump, setJump] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  function later(fn: () => void, ms: number) {
    timers.current.push(setTimeout(fn, ms))
  }

  async function act(kind: 'pet' | 'play') {
    setNote(null)
    if (kind === 'pet') {
      setCheer(true)
      later(() => setCheer(false), 1200)
    } else {
      setJump(true)
      later(() => setJump(false), 220)
      later(() => setJump(true), 440)
      later(() => setJump(false), 660)
    }
    try {
      const res = await fetch(`/api/pet/${subdomain}`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (res.ok && typeof body.fans === 'number') {
        setFans({ fans: body.fans, rank: typeof body.rank === 'number' ? body.rank : null })
      } else {
        setNote(body?.error === 'rate-limited' ? 'That’s plenty of pats for now. Come back later.' : 'Couldn’t count that one. Try again.')
      }
    } catch {
      setNote('Couldn’t count that one. Try again.')
    }
  }

  const shownMood: PetMood = cheer && stage > 0 ? 'happy' : mood

  return (
    <div className="flex flex-wrap items-start gap-x-10 gap-y-8">
      <PetScreen
        stage={stage}
        mood={shownMood}
        variant={variant}
        jump={jump}
        cheer={cheer}
        beta={beta !== null}
        label={`$${ticker}'s pet. ${stageText}. ${moodText}`}
      />

      <div className="min-w-[260px] flex-1">
        {beta !== null && (
          <p className="mb-2 text-sm font-medium text-[#6B2FD9]">
            Beta pet {beta} of {betaSlots}. Only the first {betaSlots} coins get a blue one.
          </p>
        )}
        <p className="text-[clamp(20px,2vw,26px)] font-bold tracking-[-0.01em]">{stageText}</p>
        <p className="mt-1 text-lg text-[#3A3A3A]">{moodText}</p>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          <Hearts label="Fed" n={fed} />
          <Hearts label="Joy" n={joyHearts(fans.fans)} />
        </dl>
        <div className="mt-7 flex flex-wrap gap-3">
          <button type="button" className={outlineButton} onClick={() => act('pet')}>
            Pet
          </button>
          <button type="button" className={outlineButton} onClick={() => act('play')}>
            Play
          </button>
          {stage > 0 && (
            <a className={`${outlineButton} no-underline`} href={`https://solborn.xyz/run?c=${subdomain}`}>
              Run its chart
            </a>
          )}
        </div>
        <p className="mt-4 text-sm text-[#555555]" aria-live="polite">
          {note ?? fansLine(fans.fans, fans.rank, ticker)}
        </p>
        {careText && <p className="mt-1 text-sm text-[#555555]">{careText}</p>}
        {nft && (
          <p className="mt-1 text-sm text-[#555555]">
            Its creator keeps it as an NFT.{' '}
            <a
              href={`https://core.metaplex.com/explorer/${nft}`}
              className="text-[#0A0A0A] underline underline-offset-4"
              target="_blank"
              rel="noopener noreferrer"
            >
              See it on Solana
            </a>
          </p>
        )}
        {creatorLink && (
          <p className="mt-1 text-sm text-[#555555]">
            Made ${ticker}?{' '}
            <a href={`https://solborn.xyz/pet?coin=${subdomain}#your-coins`} className="text-[#0A0A0A] underline underline-offset-4">
              Feed it and play with it on /pet
            </a>
            .
          </p>
        )}
      </div>
    </div>
  )
}
