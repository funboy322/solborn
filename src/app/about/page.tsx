/**
 * /about: what SolBorn is, what $SBORN does and doesn't do, what was built
 * and when, and what is on the bench. The log's dates are the commit dates.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { CopyButton } from '@/components/kit/CopyButton'
import { pillButton } from '@/components/kit/styles'
import { PetSprite } from '@/components/pet/PetBits'
import { shareMeta } from '@/lib/share'
import { BETA_FREE_LAUNCHES, LAUNCH_FEE_SOL, launchFeeSol } from '@/lib/launch-fee'
import { petVariant } from '@/lib/pet/state'
import { SBORN_HOLDER_MIN_TOKENS, SBORN_TOKEN_ADDRESS } from '@/lib/sborn'

const description = 'What SolBorn is, what $SBORN does and doesn’t do, and everything built so far, by date.'

export const metadata: Metadata = {
  title: 'About',
  description,
  alternates: { canonical: '/about' },
  ...shareMeta('/about', 'home', 'What is SolBorn?', description),
}

/** Newest first. */
const LOG = [
  { day: '29 Dec', what: 'The ten OG hats get their own characters and a page. The live $SBORN chart sits on the home page. Serious ideas now get a serious story, funny ones stay funny.', href: '/hats', link: 'Hats' },
  { day: '28 Dec', what: 'Run the chart: your pet jumps along a coin’s real candles with a bear behind it. New coins get pixel art pictures.', href: '/run', link: 'Run' },
  { day: '27 Dec', what: 'Neighbours to wave at, a party when a coin graduates, and ten numbered OG hats.', href: '/pet', link: 'Pet' },
  { day: '26 Dec', what: 'Launching takes one button. Coins already on pump.fun can move in too.', href: '/bring', link: 'Bring a coin' },
  { day: '25 Dec', what: 'The Village Post, a daily paper made from what really happened. Also snow.', href: '/village/news', link: 'Read it' },
  { day: '24 Dec', what: 'The village: every coin has a house, and visitors leave flowers.', href: '/village', link: 'Village' },
  { day: '23 Dec', what: 'Every coin gets a pet. The race starts, and $SBORN gets its own page.', href: '/race', link: 'Race' },
  { day: '22 Dec', what: 'The kit draws a picture for every coin and shows its live numbers from Solana.', href: '/discover', link: 'Discover' },
  { day: '21 Dec', what: 'The old app gets scrapped. Work starts on the launch kit: one line in, a whole coin out.' },
]

const NEXT = [
  { title: 'OG hats in your wallet', body: 'The ten numbered hats as NFTs that stay with the wallet that earned them. Built and tested, not switched on yet.' },
  { title: 'One high score table', body: 'Today your best run stays in your browser. It should be up against everyone else’s.' },
  { title: 'Company in the village', body: 'Neighbours’ pets are there now. Next, seeing people walk around while you do.' },
  { title: 'An Android app', body: 'The first build exists. It needs time on real phones before it goes in a store.' },
]

const label = 'text-sm font-medium text-[#555555]'
const inline = 'font-medium underline underline-offset-4'

export default function AboutPage() {
  const min = SBORN_HOLDER_MIN_TOKENS.toLocaleString('en-US')
  return (
    <KitShell>
      <SiteHeader />
      <main>
        <section className="flex flex-wrap items-end justify-between gap-x-12 gap-y-8 pb-[clamp(48px,6vw,80px)] pt-[clamp(36px,5vw,72px)]">
          <div className="min-w-0 flex-[1_1_560px]">
            <h1 className="text-[clamp(44px,9vw,120px)] font-black uppercase leading-[0.9] tracking-[-0.05em] [word-spacing:0.08em]">
              What is
              <br />
              this place?
            </h1>
            <p className="mb-0 mt-6 max-w-[620px] text-[clamp(17px,1.6vw,21px)] leading-snug text-[#3A3A3A]">
              You type an idea. SolBorn turns it into a coin with a name, a story, a picture and a page, and you
              launch it on pump.fun from your own wallet. Then the coin gets a pet, and the pet lives on what
              the coin really does: it grows as the curve sells and gets hungry when nobody trades.
            </p>
          </div>
          <div className="w-[clamp(120px,18vw,220px)]">
            <PetSprite stage={5} mood="happy" variant={petVariant('sborn')} frame={0} />
          </div>
        </section>

        <section id="sborn" className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
          <h2 className={`mb-6 ${label}`}>(Our coin)</h2>
          <div className="flex flex-wrap justify-between gap-x-16 gap-y-8">
            <p className="m-0 flex-[1_1_420px] text-[clamp(32px,4.6vw,64px)] font-black leading-[0.98] tracking-[-0.04em]">
              $SBORN does
              <br />
              one thing.
            </p>
            <div className="flex flex-[0_1_480px] flex-col gap-4 text-base leading-normal text-[#3A3A3A]">
              <p className="m-0">
                Hold {min} $SBORN and a launch costs you {launchFeeSol(true)} SOL, not {LAUNCH_FEE_SOL}.
                {BETA_FREE_LAUNCHES && ' That starts after beta. Right now launches are free for everyone.'}
              </p>
              <p className="m-0">
                It pays no share of the fees, there is nothing to stake, and it’s no claim on SolBorn. It’s a
                memecoin and it can go to zero.
              </p>
              <p className="m-0">
                Its live numbers and its pet are at{' '}
                <a href="https://sborn.solborn.xyz" className={inline}>sborn.solborn.xyz</a>.
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <code className="min-w-0 break-all text-sm text-[#0A0A0A]">{SBORN_TOKEN_ADDRESS}</code>
                <CopyButton text={SBORN_TOKEN_ADDRESS} label="Copy address" className={pillButton} />
              </div>
            </div>
          </div>
        </section>

        <section id="log" className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
          <div className="mb-4 flex flex-wrap justify-between gap-x-8 gap-y-3">
            <h2 className={label}>(Built so far)</h2>
            <p className="m-0 max-w-[360px] text-sm leading-snug">
              The dates come from the code, and{' '}
              <a href="https://github.com/funboy322/solborn/commits/launch-kit" className={inline} rel="noopener">
                the code is public
              </a>
              .
            </p>
          </div>
          <ol className="m-0 list-none p-0">
            {LOG.map((row) => (
              <li
                key={row.day}
                className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] items-baseline gap-x-8 gap-y-1 border-b border-[#DADADA] py-5 max-sm:grid-cols-[1fr_auto]"
              >
                <span className="text-[clamp(24px,2.8vw,36px)] font-extrabold tracking-[-0.03em]">{row.day}</span>
                <p className="m-0 max-w-[620px] text-base leading-normal text-[#3A3A3A] max-sm:order-last max-sm:col-span-2">
                  {row.what}
                </p>
                {row.href && (
                  <Link href={row.href} className={`py-2 text-sm ${inline}`}>
                    {row.link}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section id="next" className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
          <div className="mb-8 flex flex-wrap justify-between gap-x-8 gap-y-3">
            <h2 className={label}>(On the bench)</h2>
            <p className="m-0 max-w-[360px] text-sm leading-snug">No dates. Things move up the log when they work.</p>
          </div>
          <ul className="m-0 grid list-none grid-cols-2 gap-x-16 gap-y-10 p-0 max-sm:grid-cols-1">
            {NEXT.map((row) => (
              <li key={row.title}>
                <h3 className="m-0 text-[clamp(22px,2.2vw,28px)] font-extrabold tracking-[-0.02em]">{row.title}</h3>
                <p className="m-0 mt-2 max-w-[460px] text-base leading-normal text-[#3A3A3A]">{row.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t-[1.5px] border-[#0A0A0A] pb-[88px] pt-10">
          <h2 className={`mb-5 ${label}`}>(Who)</h2>
          <p className="m-0 max-w-[720px] text-[clamp(20px,2.2vw,28px)] font-medium leading-snug tracking-[-0.01em]">
            SolBorn is made by{' '}
            <a href="https://x.com/ungspirit" className="underline underline-offset-4" rel="noopener">@ungspirit</a>.
            Found something broken, or have an idea? Write to{' '}
            <a href="https://x.com/solborn_xyz" className="underline underline-offset-4" rel="noopener">@solborn_xyz</a>.
          </p>
        </section>
      </main>
      <SiteFooter />
    </KitShell>
  )
}
