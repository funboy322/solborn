'use client'

/**
 * Connect button in the launch kit look. Phantom always; email (Privy
 * embedded wallet) too when NEXT_PUBLIC_PRIVY_APP_ID is set. usePrivy may
 * only run under PrivyProvider, hence the two components.
 */

import { useCallback } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { WalletReadyState } from '@solana/wallet-adapter-base'
import { usePrivy } from '@privy-io/react-auth'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { pillButton } from './styles'

const PRIVY_ENABLED = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID)

function shortAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`
}

function usePhantomConnect() {
  const { wallets, wallet, select, connect } = useWallet()
  return useCallback(async () => {
    try {
      const preferred =
        wallets.find((w) => w.adapter.name === 'Phantom') ??
        wallets.find((w) => w.readyState === WalletReadyState.Installed) ??
        wallets.find((w) => w.readyState === WalletReadyState.Loadable) ??
        wallets[0]
      if (!preferred) return
      if (wallet?.adapter.name !== preferred.adapter.name) {
        select(preferred.adapter.name)
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      await connect()
    } catch (e) {
      console.warn('[wallet] connect failed', e)
    }
  }, [wallets, wallet, select, connect])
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

function PhantomOnly() {
  const signer = useSolanaSigner()
  const { disconnect, connecting } = useWallet()
  const connectPhantom = usePhantomConnect()
  if (signer.connected && signer.walletAddress) {
    return <Connected address={signer.walletAddress} onDisconnect={() => void disconnect()} />
  }
  return (
    <button type="button" className={pillButton} disabled={connecting} onClick={() => void connectPhantom()}>
      {connecting ? 'Connecting…' : 'Connect wallet'}
    </button>
  )
}

function WithPrivy() {
  const signer = useSolanaSigner()
  const { disconnect } = useWallet()
  const { login, logout, ready, authenticated } = usePrivy()
  const connectPhantom = usePhantomConnect()
  if (signer.connected && signer.walletAddress) {
    return (
      <Connected
        address={signer.walletAddress}
        onDisconnect={() => {
          if (signer.source === 'privy') {
            void logout()
            return
          }
          // Phantom active: disconnect it, and sign out of Privy too if a session exists.
          void disconnect()
          if (authenticated) void logout()
        }}
      />
    )
  }
  return (
    <span className="flex flex-wrap gap-2">
      <button type="button" className={pillButton} onClick={() => void connectPhantom()}>
        Phantom
      </button>
      <button type="button" className={pillButton} disabled={!ready} onClick={() => login()}>
        Email
      </button>
    </span>
  )
}

export function ConnectWallet() {
  return PRIVY_ENABLED ? <WithPrivy /> : <PhantomOnly />
}
