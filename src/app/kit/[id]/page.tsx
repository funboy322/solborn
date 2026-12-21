import type { Metadata } from 'next'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { KitEditorScreen } from '@/components/kit/KitEditorScreen'

export const metadata: Metadata = {
  title: 'Your launch kit',
  robots: { index: false, follow: false },
}

export default async function KitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <KitShell>
      <SiteHeader />
      <KitEditorScreen id={id} />
      <SiteFooter />
    </KitShell>
  )
}
