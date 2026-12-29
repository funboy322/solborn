'use client'

/** Under a claimed OG hat: put it in the wallet as an NFT. Hidden until the server has it set up. */

import { useCallback, useEffect, useState } from 'react'
import { VersionedTransaction } from '@solana/web3.js'
import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { accentButton } from '@/components/kit/styles'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { useWalletSignIn } from '@/lib/hooks/useWalletSignIn'
import type { OgNftStatus } from '@/lib/village/og-hat'

const ERRORS: Record<string, string> = {
  'not-enough-sol': 'This wallet needs about 0.004 SOL for it. Nothing was sent.',
  'would-fail': 'Solana would refuse this right now. Nothing was charged. Try again later.',
  'wallet-changed-tx': 'Your wallet changed the transaction, so we didn’t sign it. Nothing was sent.',
  'wallet-not-signed': 'The wallet didn’t sign. Nothing was sent.',
  expired: 'That took too long. Try again.',
  'signed-out': 'Signed out. Sign in with your wallet again.',
  'rate-limited': 'Too many tries. Try again in an hour.',
}
const LOST = 'Couldn’t reach SolBorn. Try again in a minute.'

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

async function read(): Promise<OgNftStatus | null> {
  const res = await fetch('/api/village/og/nft', { cache: 'no-store' }).catch(() => null)
  return res?.ok ? ((await res.json()) as OgNftStatus) : null
}

async function post(body: object): Promise<{ txBase64?: string; signature?: string; error?: string }> {
  const res = await fetch('/api/village/og/nft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return res.json()
}

export function OgNft() {
  const [status, setStatus] = useState<OgNftStatus | null>(null)
  const [step, setStep] = useState<'signing' | 'sending' | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const load = useCallback(async () => {
    const s = await read()
    if (s) setStatus(s)
    return s
  }, [])
  const signIn = useWalletSignIn(() => void load())
  useEffect(() => {
    let gone = false
    void read().then((s) => {
      if (s && !gone) setStatus(s)
    })
    return () => {
      gone = true
    }
  }, [])

  async function mint() {
    if (!signer.signTransaction) return
    setNote(null)
    setStep('signing')
    try {
      const prepared = await post({ action: 'prepare' })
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
      const sent = await post({ action: 'send', txBase64: toBase64(signed.serialize()) })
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

  if (!status || status.state === 'off' || status.state === 'no-number') return null
  return (
    <div className="mt-8 max-w-[560px] border-t border-[#DADADA] pt-5">
      {status.state === 'minted' ? (
        <p className="text-lg leading-snug">
          <strong>OG hat #{status.number} is in your wallet.</strong>{' '}
          <a
            className="underline underline-offset-4"
            href={`https://core.metaplex.com/explorer/${status.address}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            See it on Solana
          </a>
        </p>
      ) : (
        <>
          <p className="text-lg leading-snug">
            <strong>Want it in your wallet too?</strong> Your number becomes an NFT. It stays in that wallet: it can’t be
            sold or sent. About 0.0025 SOL goes to Solana and Metaplex, nothing to us.
          </p>
          <div className="mt-4">
            {!signer.connected ? (
              <ConnectWallet />
            ) : status.state === 'signed-out' ? (
              <button type="button" className={accentButton} disabled={signIn.busy} onClick={() => void signIn.signIn()}>
                {signIn.busy ? 'Check your wallet…' : `Sign in as ${short(signer.walletAddress ?? '')}`}
              </button>
            ) : status.state === 'ready' && signer.walletAddress !== status.wallet ? (
              <p className="text-base">The hat belongs to {short(status.wallet)}. Switch to that wallet to get it.</p>
            ) : (
              <button type="button" className={accentButton} disabled={step !== null} onClick={() => void mint()}>
                {step === 'signing' ? 'Check your wallet…' : step === 'sending' ? 'Putting it on Solana…' : 'Put it in my wallet'}
              </button>
            )}
          </div>
        </>
      )}
      {(note ?? signIn.note) && (
        <p role="alert" className="mt-3 text-sm font-medium">
          {note ?? signIn.note}
        </p>
      )}
    </div>
  )
}
