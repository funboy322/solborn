/**
 * /race/u/<publicId> — a player's score, the page their "post on X" link
 * points to. Unfurls with the /api/og/race card.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { solidButton } from '@/components/kit/styles'
import { isPublicId, playerName, scoreLine } from '@/lib/race'
import { playerStats, recentPicks } from '@/lib/race-store'
import { isRedisConfigured } from '@/lib/redis'
import { playerPetNow } from '@/lib/pet/player-pet'
import { PetScreen } from '@/components/pet/PetBits'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ publicId: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { publicId } = await params
  if (!isPublicId(publicId)) return {}
  const title = `${playerName(publicId)} on the pump.fun race`
  const image = `/api/og/race/${publicId}`
  return {
    title,
    description: 'Two pump.fun coins, 24 hours. Who goes further?',
    openGraph: { title, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, images: [image] },
    robots: { index: false },
  }
}

export default async function PlayerPage({ params }: Props) {
  const { publicId } = await params
  if (!isPublicId(publicId) || !isRedisConfigured()) notFound()
  const [stats, picks] = await Promise.all([playerStats(publicId), recentPicks(publicId, 10)])
  const settled = picks.filter((p) => p.outcome)
  if (!stats.firstAt && picks.length) stats.firstAt = Math.min(...picks.map((p) => p.pickedAt))
  const pet = playerPetNow(publicId, stats)

  return (
    <KitShell>
      <SiteHeader />
      <section className="pb-14 pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">(Race player)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          {playerName(publicId)}
        </h1>
        <div className="mt-10 flex flex-wrap items-end gap-x-10 gap-y-6">
          <PetScreen
            stage={pet.stage}
            mood={pet.mood}
            variant={pet.variant}
            label={`${playerName(publicId)}'s pet. ${pet.stageText}. ${pet.moodText}`}
          />
          <div>
            <p className="text-[clamp(20px,2vw,26px)] font-bold tracking-[-0.01em]">{pet.stageText}</p>
            <p className="mt-1 text-lg text-[#3A3A3A]">{pet.moodText}</p>
            <p className="mt-6 text-2xl font-bold">{scoreLine(stats)}</p>
          </div>
        </div>
      </section>

      <section className="border-t-[1.5px] border-[#0A0A0A] py-10">
        <h2 className="mb-6 text-sm font-medium text-[#555555]">(Latest results)</h2>
        {settled.length === 0 ? (
          <p className="text-lg">No races settled yet.</p>
        ) : (
          <ul className="flex flex-col">
            {settled.map((p) => {
              const [mine, theirs] = p.side === 'a' ? [p.a, p.b] : [p.b, p.a]
              return (
                <li key={p.pairId} className="flex justify-between gap-6 border-b border-[#DADADA] py-4 text-lg">
                  <span>
                    <strong>${mine.symbol}</strong>
                    <span className="text-[#555555]"> over ${theirs.symbol}</span>
                  </span>
                  <span className={`font-bold ${p.outcome === 'won' ? 'text-[#1F4BFF]' : 'text-[#555555]'}`}>
                    {p.outcome === 'won' ? 'Won' : p.outcome === 'lost' ? 'Lost' : 'Tie'}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <Link href="/race" className={`${solidButton} mt-10 no-underline`}>
          Play the race
        </Link>
      </section>
      <SiteFooter />
    </KitShell>
  )
}
