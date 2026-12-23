import Link from 'next/link'
import { ConnectWallet } from './ConnectWallet'

export function SiteHeader() {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-4 pt-7 text-sm leading-snug">
      <div className="flex flex-wrap items-baseline gap-x-12 gap-y-3">
        <Link href="/" className="text-lg font-black uppercase tracking-[-0.02em] no-underline">
          SolBorn
        </Link>
        <span className="text-[#555555]">Solana mainnet · pump.fun</span>
      </div>
      <nav aria-label="Main" className="flex flex-wrap items-center gap-x-7 gap-y-2">
        <Link href="/#kit" className="no-underline hover:text-[#555555]">Launch</Link>
        <Link href="/discover" className="no-underline hover:text-[#555555]">Discover</Link>
        <Link href="/race" className="no-underline hover:text-[#555555]">Race</Link>
        <Link href="/#fee" className="no-underline hover:text-[#555555]">Fee</Link>
        <ConnectWallet />
      </nav>
    </header>
  )
}
