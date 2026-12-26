/**
 * /race — "Who goes further?" Two pump.fun coins; call the one that sells
 * more of its bonding curve in the next 24 hours. The game itself is a
 * client component that talks to /api/race.
 */

import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { RaceGame } from '@/components/race/RaceGame'

export const metadata: Metadata = {
  title: 'Who goes further?',
  description: 'Two pump.fun coins, 24 hours. Call the one that sells more of its bonding curve. Points only, no wallet.',
  alternates: { canonical: '/race' },
  ...shareMeta('/race', 'race', 'Who goes further?', 'Two pump.fun coins, 24 hours. Call the one that sells more of its curve. Points only, no wallet.'),
}

export default function RacePage() {
  return (
    <KitShell>
      <SiteHeader />

      <section className="pb-14 pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">(Race)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          Who goes further?
        </h1>
        <p className="mt-6 max-w-[640px] text-lg leading-normal text-[#3A3A3A]">
          Two coins trading on pump.fun right now. Call the one that sells more of its bonding curve in the next 24
          hours. Your race starts the moment you call it, so there’s no head start for waiting. No wallet, no money:
          you play for a spot on the board.
        </p>
      </section>

      <RaceGame />

      <p className="border-t border-[#DADADA] pb-4 pt-8 text-sm leading-normal text-[#555555]">
        A script picks the pairs from coins trading on pump.fun at the start of each round. We don’t choose them and
        don’t vouch for them. Most of these coins go to zero; nothing here is advice to buy one.
      </p>

      <SiteFooter />
    </KitShell>
  )
}
