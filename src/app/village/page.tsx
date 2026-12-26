import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { VillageGame } from '@/components/village/VillageGame'

export const metadata: Metadata = {
  title: 'The village',
  description: 'A pixel village where every coin on SolBorn has a house that grows with its curve. Walk in with your pet.',
  ...shareMeta('/village', 'village', 'The coin village', 'Every coin on SolBorn has a house that grows with its curve. Walk in with your pet.'),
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
