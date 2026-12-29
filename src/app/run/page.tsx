import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { RunGame } from '@/components/run/RunGame'

const description = 'Your pet runs along a coin’s real price chart, candle by candle, with a bear behind it.'

export const metadata: Metadata = {
  title: 'Run the chart',
  description,
  ...shareMeta('/run', 'run', 'Run the chart', description),
}

export default function RunPage() {
  return (
    <KitShell>
      <SiteHeader />
      <RunGame />
      <SiteFooter />
    </KitShell>
  )
}
