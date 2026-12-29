/** /hats — the ten OG hats: what each one looks like, which are taken and how to get one. */

import type { Metadata } from 'next'
import { HatStage } from '@/components/hats/HatStage'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { isRedisConfigured } from '@/lib/redis'
import { shareMeta } from '@/lib/share'
import { ogKeys } from '@/lib/village/og-nft'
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
  const rows = [
    { title: 'How do I get one?', body: 'Help a coin’s pet in the village, then sign in with your wallet on the pet page. You get the lowest free number.' },
    { title: 'What does it cost?', body: 'The hat is free. Signing in is a message and moves nothing.' },
    {
      title: 'Is it an NFT?',
      href: keys ? `https://core.metaplex.com/explorer/collection/${keys.collection.publicKey.toBase58()}` : undefined,
      body: keys
        ? 'If you want it to be. It goes to the wallet that earned the number and stays there: it can’t be sold or sent. Solana and Metaplex take about 0.0025 SOL, we take nothing.'
        : 'It will be, if you want it to. That part is built and not switched on yet. Your number is saved with your wallet, so you can claim a hat now.',
    },
    { title: 'What is it good for?', body: 'Your pet wears it in the village and in the chart run. It promises nothing else.' },
  ]
  return (
    <KitShell>
      <SiteHeader />
      <main>
        <HatStage taken={taken} />

        <section className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
          <h2 className={`mb-8 ${label}`}>(Good to know)</h2>
          <dl className="m-0 grid grid-cols-2 gap-x-16 gap-y-10 max-sm:grid-cols-1">
            {rows.map((r) => (
              <div key={r.title}>
                <dt className="text-[clamp(22px,2.2vw,28px)] font-extrabold tracking-[-0.02em]">{r.title}</dt>
                <dd className="m-0 mt-2 max-w-[460px] text-base leading-normal text-[#3A3A3A]">
                  {r.body}
                  {r.href && (
                    <>
                      {' '}
                      <a href={r.href} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
                        See the collection on Solana
                      </a>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <SiteFooter />
    </KitShell>
  )
}
