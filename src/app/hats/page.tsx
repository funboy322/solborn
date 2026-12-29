/** /hats — the ten OG hats: what each one looks like, which are taken and how to get one. */

import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { accentButton, outlineButton } from '@/components/kit/styles'
import { isRedisConfigured } from '@/lib/redis'
import { shareMeta } from '@/lib/share'
import { OG_SLOTS } from '@/lib/village/og-hat'
import { ogKeys } from '@/lib/village/og-nft'
import { OG_PETS } from '@/lib/village/og-set'
import { ogTaken } from '@/lib/village/og-store'

export const dynamic = 'force-dynamic'

const TITLE = 'Ten OG hats'
const ABOUT = 'Ten numbered hats for the first ten players of the SolBorn village. Free, and there won’t be more.'

export const metadata: Metadata = {
  title: TITLE,
  description: ABOUT,
  alternates: { canonical: '/hats' },
  ...shareMeta('/hats', 'hats', TITLE, ABOUT),
}

/** How many are taken. Null when we can't tell, so the page never guesses. */
async function takenNow(): Promise<number | null> {
  if (!isRedisConfigured()) return null
  try {
    return await ogTaken()
  } catch (e) {
    console.error('[hats] read failed', e instanceof Error ? e.message : e)
    return null
  }
}

const label = 'm-0 text-sm font-medium text-[#555555]'

export default async function HatsPage() {
  const [taken, keys] = await Promise.all([takenNow(), ogKeys()])
  const left = taken === null ? null : Math.max(0, OG_SLOTS - taken)
  const rows = [
    { title: 'How do I get one?', body: 'Help a coin’s pet in the village, then sign in with your wallet on the pet page. You get the lowest free number.' },
    { title: 'What does it cost?', body: 'The hat is free. Signing in is a message and moves nothing.' },
    {
      title: 'Is it an NFT?',
      body: keys
        ? 'If you want it to be. It goes to the wallet that earned the number and stays there: it can’t be sold or sent. Solana and Metaplex take about 0.004 SOL, we take nothing.'
        : 'It will be, if you want it to. That part is built and not switched on yet. Your number is saved with your wallet, so you can claim a hat now.',
    },
    { title: 'What is it good for?', body: 'Your pet wears it in the village and in the chart run. It promises nothing else.' },
  ]
  return (
    <KitShell>
      <SiteHeader />
      <main>
        <section className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 pb-[clamp(32px,4vw,56px)] pt-[clamp(36px,5vw,72px)]">
          <h1 className="m-0 text-[clamp(44px,9vw,120px)] font-black uppercase leading-[0.9] tracking-[-0.05em] [word-spacing:0.08em]">
            Ten hats.
            <br />
            {left === null ? 'No more.' : left === 0 ? 'All gone.' : `${left} left.`}
          </h1>
          <div className="max-w-[420px]">
            <p className="m-0 text-lg leading-snug text-[#3A3A3A]">
              The first ten players of the village get a numbered hat for their pet. Each number has its own character.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/pet#og-hat" className={accentButton}>
                {left === 0 ? 'I have one' : 'Get a hat'}
              </Link>
              <Link href="/village" className={outlineButton}>
                Open the village
              </Link>
            </div>
          </div>
        </section>

        <ol className="m-0 grid list-none grid-cols-5 gap-x-4 gap-y-8 p-0 pb-[72px] max-lg:grid-cols-3 max-sm:grid-cols-2">
          {OG_PETS.map((pet, i) => {
            const n = i + 1
            return (
              <li key={n}>
                <Image
                  src={`/nft/og/${n}.png`}
                  alt={`Hat ${n}: a ${pet.coatName.toLowerCase()} pet in the OG hat with a ${pet.carries.toLowerCase()}`}
                  width={1024}
                  height={1024}
                  unoptimized
                  priority={n <= 5}
                  className="block h-auto w-full [image-rendering:pixelated]"
                />
                <p className="m-0 mt-3 text-xl font-extrabold leading-tight tracking-[-0.02em]">{pet.name}</p>
                <p className="m-0 mt-1 text-sm leading-snug text-[#555555]">{pet.carries}</p>
                {taken !== null && (
                  <p className={`m-0 mt-1 text-sm ${n <= taken ? 'text-[#555555]' : 'font-bold text-[#6B2FD9]'}`}>
                    {n <= taken ? 'Taken' : 'Free'}
                  </p>
                )}
              </li>
            )
          })}
        </ol>

        <section className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
          <h2 className={`mb-8 ${label}`}>(Good to know)</h2>
          <dl className="m-0 grid grid-cols-2 gap-x-16 gap-y-10 max-sm:grid-cols-1">
            {rows.map((r) => (
              <div key={r.title}>
                <dt className="text-[clamp(22px,2.2vw,28px)] font-extrabold tracking-[-0.02em]">{r.title}</dt>
                <dd className="m-0 mt-2 max-w-[460px] text-base leading-normal text-[#3A3A3A]">{r.body}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <SiteFooter />
    </KitShell>
  )
}
