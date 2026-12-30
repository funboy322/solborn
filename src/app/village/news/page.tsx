/**
 * /village/news — the Village Post: what happened in the village on a UTC
 * day, from real milestones, Most loved and flowers only. ?day=<n> picks an
 * earlier edition; today's is written as the day goes.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { pillButton } from '@/components/kit/styles'
import { PetSprite } from '@/components/pet/PetBits'
import { coinPageUrl } from '@/lib/kit'
import { petVariant, SHOW_FANS_FROM } from '@/lib/pet/state'
import { villageSnapshot } from '@/lib/village/snapshot'
import { getEdition, KEEP_DAYS, postSince, todayDay } from '@/lib/village/news-store'
import { bearStory, dateLine, type Edition } from '@/lib/village/news'
import { DISTRICTS } from '@/lib/village/layout'
import type { PetStage } from '@/lib/pet/sprite'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'The Village Post',
  description: 'What happened in the SolBorn village today: new eggs, hatches, graduations, the most loved coin and the most flowers.',
}

interface Props {
  searchParams: Promise<{ day?: string }>
}

const STAGE_OF: Record<string, PetStage> = { eggs: 0, hatchlings: 1, growing: 2, almost: 4, graduates: 5 }

export default async function VillageNewsPage({ searchParams }: Props) {
  const today = todayDay()
  const { day: raw } = await searchParams
  let edition: Edition | null = null
  let first = today - KEEP_DAYS + 1
  let day = today
  try {
    // The snapshot starts the Post on its first run, so read `since` after it.
    const snap = await villageSnapshot()
    first = Math.max(first, (await postSince()) ?? today)
    const asked = raw ? Number.parseInt(raw, 10) : today
    if (Number.isInteger(asked) && asked <= today && asked >= first) day = asked
    edition = await getEdition(day, new Map(snap.coins.map((c) => [c.slug, c.ticker])))
  } catch (e) {
    console.error('[village/news] failed', e instanceof Error ? e.message : e)
  }

  const isToday = day === today
  const shareText = edition ? `${edition.headline}\n\nThe Village Post, ${dateLine(day)}` : ''
  const shareUrl = `https://solborn.xyz/village/news?day=${day}`

  return (
    <KitShell>
      <SiteHeader />

      <section className="pb-10 pt-[clamp(48px,7vw,96px)]">
        <p className="mb-3 text-sm text-muted">(Village)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          The Village Post
        </h1>
        <p className="mt-6 text-lg text-soft">
          {dateLine(day)} · {isToday ? 'written as the day goes, closes at midnight UTC' : 'final edition'}
        </p>
      </section>

      {!edition ? (
        <section className="border-t-[1.5px] border-ink pb-16 pt-10">
          <p className="text-lg">The Post is offline right now. Try again later.</p>
        </section>
      ) : (
        <>
          <section className="border-t-[1.5px] border-ink pb-12 pt-10">
            <h2 className="max-w-[900px] text-[clamp(32px,5vw,64px)] font-extrabold leading-[0.95] tracking-[-0.04em]">
              {edition.headline}
            </h2>
            {edition.bear && (
              <p className="mt-6 max-w-[640px] text-lg leading-snug">
                {bearStory(edition.bear)}{' '}
                <Link href="/village/bear" className="underline underline-offset-4">
                  See the bear
                </Link>
              </p>
            )}
            {edition.stories.length === 0 ? (
              <p className="mt-6 max-w-[640px] text-lg leading-snug text-soft">
                {day === first && first > today - KEEP_DAYS + 1
                  ? 'The Post started this day, so it only has the moves from after it started. '
                  : `No coin moved to a new district ${isToday ? 'yet today' : 'that day'}. `}
                Districts follow the curve: {DISTRICTS.map((d) => d.name).join(', ')}.
              </p>
            ) : (
              <ul className="mt-8 flex flex-col">
                {edition.stories.map((s) => (
                  <li key={s.slug}>
                    <a href={coinPageUrl(s.slug)} className="flex items-center gap-5 border-b border-line py-3 no-underline">
                      <span className="block h-12 w-12 flex-none border-[1.5px] border-ink">
                        <PetSprite stage={STAGE_OF[s.to] ?? 1} mood="happy" variant={petVariant(s.slug)} frame={0} />
                      </span>
                      <span className="min-w-0 flex-1 text-lg leading-snug">{s.text}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-wrap gap-x-16 gap-y-8 border-t-[1.5px] border-ink pb-12 pt-10">
            <div className="flex-[1_1_280px]">
              <h3 className="text-sm font-medium text-muted">(Most loved)</h3>
              {edition.loved.length === 0 ? (
                <p className="mt-3 text-lg">Nobody petted a coin {isToday ? 'yet today' : 'that day'}.</p>
              ) : (
                <ol className="mt-3 flex flex-col">
                  {edition.loved.map((r, i) => (
                    <li key={r.slug} className="flex items-baseline gap-4 border-b border-line py-2">
                      <span className="w-7 flex-none font-bold text-muted">#{i + 1}</span>
                      <a href={coinPageUrl(r.slug)} className="flex-1 text-2xl font-extrabold tracking-[-0.03em] no-underline">
                        {r.ticker}
                      </a>
                      {r.count >= SHOW_FANS_FROM && <span className="text-soft">{r.count} people</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="flex-[1_1_280px]">
              <h3 className="text-sm font-medium text-muted">(Most flowers)</h3>
              {edition.flowers ? (
                <p className="mt-3 text-lg">
                  <a href={coinPageUrl(edition.flowers.slug)} className="text-2xl font-extrabold tracking-[-0.03em] no-underline">
                    {edition.flowers.ticker}
                  </a>{' '}
                  · {edition.flowers.count} {edition.flowers.count === 1 ? 'flower' : 'flowers'} at the door
                </p>
              ) : (
                <p className="mt-3 text-lg">
                  No flowers {isToday ? 'yet today' : 'that day'}. Walk your pet up to a house to leave one.
                </p>
              )}
            </div>
          </section>
        </>
      )}

      <nav className="flex flex-wrap items-center gap-2 border-t-[1.5px] border-ink pb-[72px] pt-8">
        {day > first && (
          <Link href={`/village/news?day=${day - 1}`} className={pillButton + ' no-underline'}>
            {dateLine(day - 1).split(',').slice(0, 2).join(',')}
          </Link>
        )}
        {!isToday && (
          <Link href={day + 1 === today ? '/village/news' : `/village/news?day=${day + 1}`} className={pillButton + ' no-underline'}>
            {day + 1 === today ? 'Today' : dateLine(day + 1).split(',').slice(0, 2).join(',')}
          </Link>
        )}
        <Link href="/village" className={pillButton + ' no-underline'}>
          Walk in the village
        </Link>
        {edition && (
          <a
            href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={pillButton + ' no-underline'}
          >
            Share on X
          </a>
        )}
      </nav>

      <SiteFooter />
    </KitShell>
  )
}
