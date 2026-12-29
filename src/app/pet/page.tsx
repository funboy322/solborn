import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { TamaGame } from '@/components/pet/TamaGame'

export const metadata: Metadata = {
  title: 'Your pet',
  description: 'A pixel pet to feed, play with and put to bed. Earn snacks from the pump.fun race and by petting coins.',
  ...shareMeta('/pet', 'pet', 'Your SolBorn pet', 'A pixel pet to feed, play with and put to bed. No wallet needed.'),
}

export default function PetPage() {
  return (
    <KitShell>
      <SiteHeader />
      <TamaGame />
      <SiteFooter />
    </KitShell>
  )
}
