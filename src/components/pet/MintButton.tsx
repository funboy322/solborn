'use client'

import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { accentButton } from '@/components/kit/styles'
import type { useCoreMint } from '@/lib/hooks/useCoreMint'

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

/** Connect, sign in or mint, whichever is next. `wallet` is the one that may mint, once we know it. */
export function MintButton({ core, wallet, thing }: { core: Omit<ReturnType<typeof useCoreMint>, 'status'>; wallet: string | null; thing: string }) {
  const { signer, signIn, step, mint } = core
  if (!signer.connected) return <ConnectWallet />
  if (!wallet)
    return (
      <button type="button" className={accentButton} disabled={signIn.busy} onClick={() => void signIn.signIn()}>
        {signIn.busy ? 'Check your wallet…' : `Sign in as ${short(signer.walletAddress ?? '')}`}
      </button>
    )
  if (signer.walletAddress !== wallet)
    return (
      <p className="text-base">
        The {thing} belongs to {short(wallet)}. Switch to that wallet to get it.
      </p>
    )
  return (
    <button type="button" className={accentButton} disabled={step !== null} onClick={() => void mint()}>
      {step === 'signing' ? 'Check your wallet…' : step === 'sending' ? 'Putting it on Solana…' : 'Put it in my wallet'}
    </button>
  )
}
