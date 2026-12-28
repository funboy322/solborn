'use client'

/**
 * Connect button in the launch kit look. "Wallet" opens a list of every
 * Solana wallet the browser has (wallet-adapter finds Wallet Standard ones
 * on its own: Backpack, Solflare, Jupiter, OKX…), Phantom first; email
 * (Privy embedded wallet) too when NEXT_PUBLIC_PRIVY_APP_ID is set.
 * usePrivy may only run under PrivyProvider, hence the two components.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWallet, type Wallet } from '@solana/wallet-adapter-react'
import { WalletReadyState, type WalletName } from '@solana/wallet-adapter-base'
import { usePrivy } from '@privy-io/react-auth'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { pillButton } from './styles'

const PRIVY_ENABLED = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID)

function shortAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`
}

const MWA = 'Mobile Wallet Adapter'
/** On Android, MWA is the phone's own wallet app; say that instead of the protocol name. */
const label = (w: Wallet) => (w.adapter.name === MWA ? 'Wallet app on this phone' : w.adapter.name)

const usable = (w: Wallet) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable

/** The phone's wallet app first, then installed extensions, web wallets, ones to install; Phantom first among equals. */
function sortWallets(list: Wallet[]): Wallet[] {
  const tier = (w: Wallet) =>
    w.readyState === WalletReadyState.Installed ? 0 : w.readyState === WalletReadyState.Loadable ? 2 : 4
  const rank = (w: Wallet) =>
    w.adapter.name === MWA && usable(w) ? -1 : tier(w) + (w.adapter.name === 'Phantom' ? 0 : 1)
  return [...list].sort((a, b) => rank(a) - rank(b) || a.adapter.name.localeCompare(b.adapter.name))
}

function useConnectTo() {
  const { select } = useWallet()
  return useCallback(
    async (w: Wallet) => {
      try {
        // Selecting makes wallet-adapter follow this adapter's events; connecting it directly
        // avoids waiting a render for the selection to land.
        select(w.adapter.name as WalletName)
        await w.adapter.connect()
      } catch (e) {
        console.warn('[wallet] connect failed', e)
      }
    },
    [select],
  )
}

/** The "Wallet" button and its list. */
function WalletMenu() {
  const { wallets, connecting } = useWallet()
  const connectTo = useConnectTo()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const list = sortWallets(wallets)
  const anyInstalled = list.some((w) => w.readyState === WalletReadyState.Installed)

  return (
    <span ref={root} className="relative inline-flex">
      <button
        type="button"
        className={pillButton}
        disabled={connecting}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {connecting ? 'Connecting…' : 'Wallet'}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-[280px] border-[1.5px] border-[#0A0A0A] bg-white p-2 text-left text-[#0A0A0A] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 max-sm:top-auto max-sm:w-auto max-sm:pb-[max(8px,env(safe-area-inset-bottom))]"
        >
          <p className="px-3 pb-2 pt-1 text-sm text-[#555555]">(Solana wallets)</p>
          {list.map((w) => {
            const ready = usable(w)
            const row = 'flex w-full items-center gap-3 px-3 py-2.5 max-sm:py-3.5 text-base no-underline hover:bg-[#F2F2F2]'
            const inner = (
              <>
                {/* Icons are data URIs the wallets ship themselves. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={w.adapter.icon} alt="" width={24} height={24} className="h-6 w-6 flex-none" />
                <span className="flex-1 text-left font-bold">{label(w)}</span>
                <span className="text-sm text-[#555555]">
                  {w.readyState === WalletReadyState.Installed ? 'Detected' : ready ? 'Web' : 'Get it'}
                </span>
              </>
            )
            return ready ? (
              <button
                key={w.adapter.name}
                type="button"
                role="menuitem"
                className={row}
                onClick={() => {
                  setOpen(false)
                  void connectTo(w)
                }}
              >
                {inner}
              </button>
            ) : (
              <a key={w.adapter.name} role="menuitem" className={row} href={w.adapter.url} target="_blank" rel="noreferrer">
                {inner}
              </a>
            )
          })}
          {!anyInstalled && (
            <p className="px-3 pb-1 pt-2 text-sm leading-snug text-[#555555]">
              No Solana wallet in this browser. Install one, or open solborn.xyz in your wallet app’s browser.
            </p>
          )}
        </div>
      )}
    </span>
  )
}

function Connected({ address, onDisconnect }: { address: string; onDisconnect: () => void }) {
  return (
    <span className="flex items-center gap-3">
      <span className="font-bold tabular-nums">{shortAddress(address)}</span>
      <button type="button" onClick={onDisconnect} className="text-[#555555] underline underline-offset-4">
        Disconnect
      </button>
    </span>
  )
}

function WalletOnly() {
  const signer = useSolanaSigner()
  const { disconnect } = useWallet()
  if (signer.connected && signer.walletAddress) {
    return <Connected address={signer.walletAddress} onDisconnect={() => void disconnect()} />
  }
  return <WalletMenu />
}

function WithPrivy() {
  const signer = useSolanaSigner()
  const { disconnect } = useWallet()
  const { login, logout, ready, authenticated } = usePrivy()
  if (signer.connected && signer.walletAddress) {
    return (
      <Connected
        address={signer.walletAddress}
        onDisconnect={() => {
          if (signer.source === 'privy') {
            void logout()
            return
          }
          // A browser wallet is active: disconnect it, and sign out of Privy too if a session exists.
          void disconnect()
          if (authenticated) void logout()
        }}
      />
    )
  }
  return (
    <span className="flex flex-wrap gap-2">
      <WalletMenu />
      <button type="button" className={pillButton} disabled={!ready} onClick={() => login()}>
        Email
      </button>
    </span>
  )
}

export function ConnectWallet() {
  return PRIVY_ENABLED ? <WithPrivy /> : <WalletOnly />
}
