'use client'

/**
 * A kit after it is written: the finished coin first, the launch beside it,
 * and the fields to change it folded away below.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useKitStore, useKitsHydrated } from '@/lib/kit-store'
import { CoinPicture } from './CoinPicture'
import { KitFields } from './KitFields'
import { LaunchBar } from './LaunchBar'
import { PublishPanel } from './PublishPanel'
import { ShareCoin } from './ShareCoin'
import { ThreadEditor } from './ThreadEditor'

/** One line that opens to the fields behind it. */
function Fold({ title, startOpen = false, children }: { title: string; startOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <div className="border-t-[1.5px] border-[#0A0A0A]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[72px] w-full items-center justify-between gap-6 text-left text-[clamp(20px,2vw,26px)] font-extrabold tracking-[-0.02em] hover:text-[#555555]"
      >
        {title}
        <span className="flex-none text-sm font-medium tracking-normal underline underline-offset-4">
          {open ? 'Close' : 'Open'}
        </span>
      </button>
      {open && children}
    </div>
  )
}

export function KitEditorScreen({ id }: { id: string }) {
  const hydrated = useKitsHydrated()
  const kit = useKitStore((s) => s.kits[id])

  if (!hydrated) return <p className="py-24 text-[#555555]">Loading your kit…</p>

  if (!kit) {
    return (
      <div className="py-24">
        <h1 className="text-[clamp(40px,6vw,80px)] font-black leading-none tracking-[-0.04em]">Kit not found</h1>
        <p className="mt-6 max-w-[560px] text-lg leading-normal text-[#3A3A3A]">
          Drafts are saved in the browser where you made them. Claimed kits come back when you connect
          the same wallet on the <Link href="/#kits" className="underline underline-offset-4">home page</Link>.
        </p>
      </div>
    )
  }

  const live = Boolean(kit.contractAddress)
  const posts = kit.thread.tweets.length

  return (
    <div className="pb-20 pt-12">
      <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
        {live ? 'It’s live' : 'Here’s your coin'}
      </h1>
      <p className="mt-6 max-w-[640px] text-lg leading-normal text-[#3A3A3A]">
        {live
          ? 'You can still change the words on its page. Republish when you’re done.'
          : 'Nothing is on Solana yet. Launch it, change it, or just show it to someone.'}
      </p>
      <div className="mt-8 flex flex-wrap items-start gap-x-16 gap-y-12 sm:mt-14">
        <div className="min-w-0 flex-[999_1_560px]">
          <CoinPicture kit={kit} />
          <ShareCoin kit={kit} />
          {/* Open from the start only when a missing name or ticker blocks the launch. */}
          <Fold
            title={live ? 'Change the story or page' : 'Change the name, story or page'}
            startOpen={!kit.brief.name.trim() || kit.brief.ticker.length < 2}
          >
            <KitFields kit={kit} />
          </Fold>
          <Fold title={posts > 0 ? `Read the ${posts} posts for X` : 'Write posts for X'}>
            <ThreadEditor kit={kit} />
          </Fold>
        </div>
        <div className="min-w-0 flex-[1_1_320px] lg:sticky lg:top-8">
          <PublishPanel kit={kit} />
        </div>
      </div>
      {!live && <LaunchBar ticker={kit.brief.ticker} />}
    </div>
  )
}
