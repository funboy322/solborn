/** /check/<mint> — one coin's report. The numbers load in the browser, so opening the page costs no Solana reads by itself. */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CheckCoin } from '@/components/check/CheckCoin'
import { CheckForm } from '@/components/check/CheckForm'
import { KitShell } from '@/components/kit/KitShell'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { checkMeta } from '@/lib/check-meta'
import { isMintAddress } from '@/lib/mint-address'

interface Props {
  params: Promise<{ mint: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { mint } = await params
  return checkMeta(isMintAddress(mint) ? mint : null)
}

export default async function CheckCoinPage({ params }: Props) {
  const { mint } = await params
  if (!isMintAddress(mint)) notFound()
  return (
    <KitShell>
      <SiteHeader />
      <div className="pb-24 pt-12">
        <CheckForm key={mint} start={mint} />
        <CheckCoin key={`coin-${mint}`} mint={mint} />
      </div>
      <SiteFooter />
    </KitShell>
  )
}
