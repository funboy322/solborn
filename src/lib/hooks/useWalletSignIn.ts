'use client'

/** Prove the connected wallet to the server with a signed message; the session lasts 30 days. */

import { useState } from 'react'
import { signPetSignIn } from '@/lib/pet/wallet-signin'
import { useSolanaSigner } from './useSolanaSigner'

export function useWalletSignIn(onSignedIn: () => void) {
  const signer = useSolanaSigner()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  async function signIn() {
    setBusy(true)
    setNote(null)
    let signed
    try {
      const challenge = await fetch('/api/tama/coins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'challenge' }),
      })
      const { issuedAt } = (await challenge.json()) as { issuedAt?: number }
      if (!challenge.ok || typeof issuedAt !== 'number') throw new Error('no challenge')
      try {
        signed = await signPetSignIn(signer, issuedAt)
      } catch {
        setNote('The wallet didn’t sign. Nothing was sent.')
        return
      }
      const res = await fetch('/api/tama/coins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'signin', ...signed }),
      })
      if (!res.ok) {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error
        setNote(
          code === 'auth-expired'
            ? 'That took too long. Sign again.'
            : code === 'auth-invalid'
              ? 'Your wallet’s signature didn’t match this wallet. If it’s a Ledger or a multisig, try a regular wallet.'
              : 'Couldn’t sign you in. Try again in a minute.',
        )
        return
      }
      onSignedIn()
    } catch {
      setNote('Couldn’t reach SolBorn. Try again in a minute.')
    } finally {
      setBusy(false)
    }
  }

  return { signer, busy, note, signIn }
}
