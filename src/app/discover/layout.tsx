import type { Metadata } from 'next'
import { shareMeta } from '@/lib/share'

export const metadata: Metadata = {
  title: 'Discover — coins on SolBorn',
  description:
    'Solana memecoins on SolBorn. Each has its own page with lore, how to buy and the contract address.',
  alternates: { canonical: '/discover' },
  ...shareMeta('/discover', 'discover', 'Meet the coins on SolBorn', 'Solana memecoins, each with its own page and a pet that grows with its curve.'),
}

export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  return children
}
