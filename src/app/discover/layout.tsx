import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Discover — coins on SolBorn',
  description:
    'Solana memecoins on SolBorn. Each has its own page with lore, how to buy and the contract address.',
  alternates: { canonical: '/discover' },
  openGraph: {
    title: 'Discover · SolBorn',
    description: 'Solana memecoins on SolBorn, each with its own page and pet.',
    url: '/discover',
  },
  twitter: {
    title: 'Discover · SolBorn',
    description: 'Solana memecoins on SolBorn, each with its own page and pet.',
  },
}

export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  return children
}
