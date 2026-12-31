import Link from 'next/link'
import { ConnectWallet } from './ConnectWallet'
import { HolidayNote } from './HolidayNote'
import { ThemeSwitch } from './ThemeSwitch'
import { BETA_FREE_LAUNCHES } from '@/lib/launch-fee'
import { BETA_PET_SLOTS } from '@/lib/pet/beta'

export function SiteHeader() {
  return (
    <>
      {BETA_FREE_LAUNCHES && (
        <p className="m-0 border-b-[1.5px] border-ink py-2.5 text-sm leading-snug">
          <span className="font-bold text-accent-ink">(Beta)</span> Launches are free while we test
          <span className="max-sm:hidden">
            , and the first {BETA_PET_SLOTS} coins launched here get a blue pet for good
          </span>
          . Some things may break.
          <span className="max-sm:hidden">
            <HolidayNote />
          </span>
        </p>
      )}
    <header className="flex flex-wrap items-center gap-x-7 gap-y-2 pt-7 text-sm leading-snug max-sm:pt-4">
      <div className="mr-auto flex flex-wrap items-baseline gap-x-12 gap-y-3">
        <Link href="/" className="text-lg font-black uppercase tracking-[-0.02em] no-underline">
          SolBorn
        </Link>
        <span className="text-muted max-sm:hidden">Solana mainnet · pump.fun</span>
      </div>
      <nav aria-label="Main" className="flex flex-wrap items-center gap-x-7 gap-y-2 max-sm:order-last max-sm:basis-full max-sm:justify-between max-sm:gap-x-2 max-sm:gap-y-0 max-sm:text-[13px] max-sm:[&_a]:py-2.5">
        <Link href="/#kit" className="no-underline hover:text-muted">Launch</Link>
        <Link href="/bring" className="no-underline hover:text-muted">Bring<span className="max-sm:hidden"> a coin</span></Link>
        <Link href="/check" className="no-underline hover:text-muted">Check</Link>
        <Link href="/discover" className="no-underline hover:text-muted">Discover</Link>
        <Link href="/run" className="no-underline hover:text-muted">Run</Link>
        <Link href="/race" className="no-underline hover:text-muted">Race</Link>
        <Link href="/pet" className="no-underline hover:text-muted">Pet</Link>
        <Link href="/village" className="no-underline hover:text-muted">Village</Link>
      </nav>
      <div className="flex items-center gap-2">
        <ThemeSwitch />
        <ConnectWallet />
      </div>
    </header>
    </>
  )
}
