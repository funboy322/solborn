import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { BearClearing } from '@/components/village/BearClearing'
import { dayOf } from '@/lib/pet/state'
import { weekOf } from '@/lib/village/bear'

const title = 'The bear'
const description = 'A bear walks into the village every Monday. Every candle your pet survives on the run of the day takes one off its health.'

// The share card changes with the week.
export const dynamic = 'force-dynamic'

export function generateMetadata(): Metadata {
  const card = shareMeta('/village/bear', 'village', title, description)
  const images = [{ url: `/api/og/bear?week=${weekOf(dayOf(Date.now()))}`, width: 1200, height: 630, alt: title }]
  return {
    title,
    description,
    alternates: { canonical: '/village/bear' },
    openGraph: { ...card.openGraph, images },
    twitter: { ...card.twitter, images },
  }
}

export default function BearPage() {
  return (
    <KitShell>
      <SiteHeader />
      <BearClearing />
      <SiteFooter />
    </KitShell>
  )
}
