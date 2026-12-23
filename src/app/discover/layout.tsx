import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Discover — coins launched with SolBorn',
  description:
    'Solana memecoins launched with SolBorn. Each has its own page with lore, how to buy and the contract address.',
  alternates: { canonical: '/discover' },
  openGraph: {
    title: 'Discover · SolBorn',
    description: 'Solana memecoins launched with SolBorn.',
    url: '/discover',
  },
  twitter: {
    title: 'Discover · SolBorn',
    description: 'Solana memecoins launched with SolBorn.',
  },
}

export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  return children
}
