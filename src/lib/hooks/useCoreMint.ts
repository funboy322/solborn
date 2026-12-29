'use client'

/** Put one of our NFTs in the connected wallet: read where it stands, prepare, sign, send, wait for Solana. */

import { useCallback, useEffect, useState } from 'react'
import { VersionedTransaction } from '@solana/web3.js'
import { useSolanaSigner } from './useSolanaSigner'
import { useWalletSignIn } from './useWalletSignIn'

const ERRORS: Record<string, string> = {
  'not-enough-sol': 'This wallet needs about 0.004 SOL for it. Nothing was sent.',
  'would-fail': 'Solana would refuse this right now. Nothing was charged. Try again later.',
  'wallet-changed-tx': 'Your wallet changed the transaction, so we didn’t sign it. Nothing was sent.',
  'wallet-not-signed': 'The wallet didn’t sign. Nothing was sent.',
  'not-yours': 'Only the wallet that created this coin can take its pet.',
  expired: 'That took too long. Try again.',
  'signed-out': 'Signed out. Sign in with your wallet again.',
  'rate-limited': 'Too many tries. Try again in an hour.',
}
const LOST = 'Couldn’t reach SolBorn. Try again in a minute.'

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))

async function read<S>(url: string): Promise<S | null> {
  const res = await fetch(url, { cache: 'no-store' }).catch(() => null)
  return res?.ok ? ((await res.json()) as S) : null
}

async function post(url: string, body: object): Promise<{ txBase64?: string; signature?: string; error?: string }> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return res.json()
}

export function useCoreMint<S extends { state: string }>(url: string) {
  const [status, setStatus] = useState<S | null>(null)
  const [step, setStep] = useState<'signing' | 'sending' | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const load = useCallback(async () => {
    const s = await read<S>(url)
    if (s) setStatus(s)
    return s
  }, [url])
  const signIn = useWalletSignIn(() => void load())
  useEffect(() => {
    let gone = false
    void read<S>(url).then((s) => {
      if (s && !gone) setStatus(s)
    })
    return () => {
      gone = true
    }
  }, [url])

  async function mint() {
    if (!signer.signTransaction) return
    setNote(null)
    setStep('signing')
    try {
      const prepared = await post(url, { action: 'prepare' })
      if (prepared.error === 'already-minted') return void (await load())
      if (!prepared.txBase64) return setNote(ERRORS[prepared.error ?? ''] ?? LOST)
      let signed: VersionedTransaction
      try {
        signed = await signer.signTransaction(
          VersionedTransaction.deserialize(Uint8Array.from(atob(prepared.txBase64), (c) => c.charCodeAt(0))),
        )
      } catch {
        return setNote(ERRORS['wallet-not-signed'])
      }
      setStep('sending')
      const sent = await post(url, { action: 'send', txBase64: toBase64(signed.serialize()) })
      if (!sent.signature && sent.error !== 'already-minted') return setNote(ERRORS[sent.error ?? ''] ?? LOST)
      for (let i = 0; i < 20; i++) {
        if ((await load())?.state === 'minted') return
        await new Promise((r) => setTimeout(r, 2000))
      }
      setNote('Solana hasn’t confirmed it yet. Reload this page in a minute before trying again.')
    } catch {
      setNote(LOST)
    } finally {
      setStep(null)
    }
  }

  return { status, step, note: note ?? signIn.note, signer, signIn, mint }
}
