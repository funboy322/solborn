import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { RunGame } from '@/components/run/RunGame'
import { isPublicId, playerName } from '@/lib/race'

const title = 'Run the chart'
const description = 'One chart a day, the same for everyone. Your pet runs along real prices, candle by candle, with a bear behind it.'

interface Props {
  searchParams: Promise<{ vs?: string | string[] }>
}

/** A challenge link unfurls with the sender's run. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { vs } = await searchParams
  const page = { title, description, alternates: { canonical: '/run' } }
  if (typeof vs !== 'string' || !isPublicId(vs)) return { ...page, ...shareMeta('/run', 'run', title, description) }
  const dare = `Can you outrun ${playerName(vs)}?`
  const images = [{ url: `/api/og/run/${vs}`, width: 1200, height: 630, alt: dare }]
  const card = shareMeta(`/run?vs=${vs}`, 'run', dare, description)
  return { ...page, openGraph: { ...card.openGraph, images }, twitter: { ...card.twitter, images } }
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
