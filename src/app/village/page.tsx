import type { Metadata } from 'next'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { VillageGame } from '@/components/village/VillageGame'

export const metadata: Metadata = {
  title: 'The village',
  description: 'A pixel village where every coin launched with SolBorn has a house that grows with its curve. Walk in with your pet.',
}

export default function VillagePage() {
  return (
    <KitShell>
      <SiteHeader />
      <VillageGame />
      <SiteFooter />
    </KitShell>
  )
}
