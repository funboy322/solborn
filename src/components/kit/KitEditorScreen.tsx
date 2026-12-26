'use client'

import Link from 'next/link'
import { useKitStore, useKitsHydrated } from '@/lib/kit-store'
import { CoinPicture } from './CoinPicture'
import { KitFields } from './KitFields'
import { LaunchBar } from './LaunchBar'
import { PublishPanel } from './PublishPanel'
import { ThreadEditor } from './ThreadEditor'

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

  return (
    <div className="pb-20 pt-12">
      <p className="mb-3 text-sm text-[#555555]">({kit.brief.name})</p>
      <h1 className="text-[clamp(56px,11vw,160px)] font-black uppercase leading-[0.85] tracking-[-0.055em] [overflow-wrap:anywhere]">
        {`$${kit.brief.ticker || '…'}`}
      </h1>
      {kit.brief.tagline && (
        <p className="mt-6 max-w-[640px] text-[clamp(20px,2.2vw,28px)] font-medium leading-tight tracking-[-0.02em]">
          {kit.brief.tagline}
        </p>
      )}
      <div className="mt-14 flex flex-wrap items-start gap-x-16 gap-y-12">
        <div className="min-w-0 flex-[999_1_560px]">
          <CoinPicture kit={kit} />
          <KitFields kit={kit} />
          <ThreadEditor kit={kit} />
        </div>
        <div className="min-w-0 flex-[1_1_320px] lg:sticky lg:top-8">
          <PublishPanel kit={kit} />
        </div>
      </div>
      {!kit.contractAddress && <LaunchBar ticker={kit.brief.ticker} />}
    </div>
  )
}
