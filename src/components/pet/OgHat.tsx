'use client'

/** The ten numbered OG hats: how many are left, what it takes, and the claim. */

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { accentButton, outlineButton } from '@/components/kit/styles'
import { HAT_ART, artPixels } from '@/components/village/draw'
import { useWalletSignIn } from '@/lib/hooks/useWalletSignIn'
import { OgNft } from './OgNft'
import { ogPost, type OgStatus } from '@/lib/village/og-hat'

const ERRORS: Record<string, string> = {
  'all-gone': 'All ten are taken, and this wallet doesn’t have one.',
  'not-helped': 'Help one coin’s pet in the village first, then come back.',
  'pet-has-one': 'This pet already wears an OG hat from another wallet.',
  'network-has-one': 'Someone on your internet connection already has one. It’s one hat per connection.',
  'signed-out': 'Signed out. Sign in with your wallet again.',
  'no-pet': 'Your pet hasn’t hatched yet. Reload this page and try again.',
  'rate-limited': 'Too many tries. Try again in an hour.',
  busy: 'One thing at a time. Try again.',
}

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

function HatPicture() {
  return (
    <svg viewBox="-1 -1 15 10" shapeRendering="crispEdges" className="block w-[150px]" aria-hidden>
      {artPixels(HAT_ART.og, 6.5, 7).map((p, i) => (
        <rect key={i} x={p.x} y={p.y} width={1} height={1} fill={p.c} />
      ))}
    </svg>
  )
}

export function OgHat({ og, onStatus, onSignedIn }: { og: OgStatus; onStatus: (s: OgStatus) => void; onSignedIn: () => void }) {
  const { signer, busy, note, signIn } = useWalletSignIn(onSignedIn)
  const [claiming, setClaiming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The section arrives after the page, so the browser can't scroll to it by itself.
  useEffect(() => {
    if (window.location.hash === '#og-hat') document.getElementById('og-hat')?.scrollIntoView()
  }, [])
  const left = Math.max(0, og.slots - og.taken)

  async function claim() {
    setClaiming(true)
    setError(null)
    try {
      const res = await fetch('/api/village/og', { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.status) {
        setError(ERRORS[body.error] ?? 'Couldn’t hand over the hat. Try again.')
        if (body.error === 'signed-out' || body.error === 'all-gone') onSignedIn()
        return
      }
      onStatus(body.status)
    } catch {
      setError('Couldn’t reach SolBorn. Try again in a minute.')
    } finally {
      setClaiming(false)
    }
  }

  return (
    <section id="og-hat" className="flex scroll-mt-6 flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-16 pt-10">
      <h2 className="flex-[1_1_200px] text-sm font-medium text-[#555555]">(OG hat)</h2>
      <div className="flex min-w-0 flex-[999_1_560px] flex-wrap items-start gap-x-12 gap-y-6">
        {og.mine ? (
          <Image src={`/nft/og/${og.mine}.png`} alt={`OG hat ${og.mine}`} width={1024} height={1024} unoptimized className="block h-auto w-[220px] [image-rendering:pixelated]" />
        ) : (
          <HatPicture />
        )}
        <div className="min-w-0 flex-[1_1_320px]">
          <p className="text-[clamp(28px,3.4vw,44px)] font-extrabold leading-none tracking-[-0.03em]">
            {og.mine ? `You’re OG #${og.mine}` : left > 0 ? `${og.taken} of ${og.slots} taken` : 'All ten are taken'}
          </p>
          {og.mine ? (
            <>
              <p className="mt-4 max-w-[560px] text-lg leading-snug">
                The number stays with your wallet. Sign in from another browser and the hat moves to your pet there.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/village" className={outlineButton}>
                  Show it in the village
                </Link>
                <a
                  className={outlineButton}
                  href={`https://x.com/intent/post?text=${encodeURIComponent(ogPost(og.mine))}&url=${encodeURIComponent(`https://solborn.xyz/hats#${og.mine}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Share on X
                </a>
              </div>
              <OgNft />
            </>
          ) : (
            <>
              <p className="mt-4 max-w-[560px] text-lg leading-snug">
                {left > 0
                  ? 'The first ten players get a numbered hat for their pet. There won’t be more. It’s free and it’s for fun.'
                  : 'There won’t be more. If one of them is yours, sign in with its wallet to put it on this pet.'}
                {' '}
                <Link href="/hats" className="underline underline-offset-4">
                  See all ten
                </Link>
              </p>
              {left > 0 && (
                <ol className="mt-5 max-w-[560px] border-t border-[#DADADA]">
                  <Step done={og.helped}>
                    Help a coin’s pet in <Link href="/village" className="underline underline-offset-4">the village</Link>:
                    walk up to a house and do what it asks.
                  </Step>
                  <Step done={Boolean(og.wallet)}>
                    Sign in with your wallet{og.wallet ? `: ${short(og.wallet)}` : '. It’s a message, free, and moves nothing.'}
                  </Step>
                </ol>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {og.wallet ? (
                  <button type="button" className={accentButton} disabled={claiming || (left > 0 && !og.helped)} onClick={() => void claim()}>
                    {claiming ? 'Getting it…' : left > 0 ? 'Get my OG hat' : 'I have one'}
                  </button>
                ) : signer.connected ? (
                  <button type="button" className={accentButton} disabled={busy} onClick={() => void signIn()}>
                    {busy ? 'Check your wallet…' : `Sign in as ${short(signer.walletAddress ?? '')}`}
                  </button>
                ) : (
                  <ConnectWallet />
                )}
              </div>
            </>
          )}
          {(error ?? note) && (
            <p role="alert" className="mt-3 text-sm font-medium">
              {error ?? note}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-baseline justify-between gap-6 border-b border-[#DADADA] py-3 text-base leading-snug">
      <span>{children}</span>
      <span className={`flex-none text-sm ${done ? 'font-bold' : 'text-[#555555]'}`}>{done ? 'Done' : 'To do'}</span>
    </li>
  )
}
