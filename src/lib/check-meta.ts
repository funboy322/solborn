/** Titles and share cards for /check. The card is drawn per coin by api/og/check. */

import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'

export function checkMeta(mint: string | null): Metadata {
  const title = 'Is the dev still here?'
  const description = 'Paste a pump.fun coin and see when its creator wallet was last used, what it sold, what it locked, and whether the dev checked in this week.'
  const path = mint ? `/check/${mint}` : '/check'
  const images = [{ url: `/api/og/check/${mint ?? 'any'}`, width: 1200, height: 630, alt: title }]
  const card = shareMeta(path, 'check', title, description)
  return {
    title,
    description,
    alternates: { canonical: path },
    // Reports change by the hour and there are millions of coins: only /check itself belongs in search.
    ...(mint ? { robots: { index: false, follow: true } } : {}),
    openGraph: { ...card.openGraph, images },
    twitter: { ...card.twitter, images },
  }
}
