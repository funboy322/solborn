/** /check — paste a pump.fun coin, see whether its dev is still around. */

import type { Metadata } from 'next'
import { CheckForm } from '@/components/check/CheckForm'
import { RecentCheckins } from '@/components/check/RecentCheckins'
import { KitShell } from '@/components/kit/KitShell'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { checkMeta } from '@/lib/check-meta'

export const metadata: Metadata = checkMeta(null)

export default function CheckPage() {
  return (
    <KitShell>
      <SiteHeader />
      <section className="pb-14 pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-muted">(Any pump.fun coin)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">Is the dev still here?</h1>
        <p className="mt-6 max-w-[640px] text-lg leading-normal text-soft">
          Paste a coin. You’ll see when the creator wallet was last used, what it sold, what it locked, and whether the dev signed
          in this week. Holders can say what they think, and the page shows if they still hold.
        </p>
      </section>
      <CheckForm />
      <RecentCheckins />
      <section className="mt-16 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pb-24 pt-8">
        <h2 className="flex-[1_1_200px] text-sm font-medium text-muted">(Are you the dev?)</h2>
        <p className="m-0 min-w-0 max-w-[720px] flex-[999_1_560px] text-lg leading-snug">
          Find your coin, sign one line about what you did this week, and its page says you’re here for seven days. It’s free, and
          nobody but the creator wallet can sign.
        </p>
      </section>
      <SiteFooter />
    </KitShell>
  )
}
