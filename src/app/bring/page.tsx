/** /bring — a pet, a page and a house for a coin already on pump.fun. */

import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { BringCoin } from '@/components/bring/BringCoin'

export const metadata: Metadata = {
  title: 'Bring your coin',
  description:
    'Already launched on pump.fun? Sign one message with the creator wallet and your coin gets a pet, its own page and a house in the village. Free, no transaction.',
  alternates: { canonical: '/bring' },
  ...shareMeta('/bring', 'bring', 'Bring your coin to SolBorn', 'Already on pump.fun? Sign one message with the creator wallet and your coin gets a pet, a page and a house.'),
}

export default function BringPage() {
  return (
    <KitShell>
      <SiteHeader />
      <section className="pb-14 pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">(Already on pump.fun?)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          Bring your coin
        </h1>
        <p className="mt-6 max-w-[640px] text-lg leading-normal text-[#3A3A3A]">
          Your coin keeps its address, its chart and its holders. Here it gets a pet that grows with the curve, its own
          page and a house in the village. You sign one message with the wallet that created it. No transaction, no fee.
        </p>
      </section>
      <BringCoin />
      <SiteFooter />
    </KitShell>
  )
}
