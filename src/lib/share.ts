import type { Metadata } from 'next'

/**
 * Share-card tags for a page: its own title, text and picture from public/og
 * (drawn by scripts/share-cards.mjs). Next does not merge openGraph or twitter
 * with the layout's, so every field is here. X keeps a picture for days: when
 * one changes, give the file a new name.
 */
export function shareMeta(path: string, card: string, title: string, description: string): Pick<Metadata, 'openGraph' | 'twitter'> {
  const images = [{ url: `/og/${card}-2.png`, width: 2400, height: 1260, alt: title }]
  return {
    openGraph: { title, description, url: path, siteName: 'SolBorn', type: 'website', locale: 'en_US', images },
    twitter: { card: 'summary_large_image', title, description, images, site: '@solborn_xyz', creator: '@solborn_xyz' },
  }
}
