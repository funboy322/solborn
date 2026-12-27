'use client'

/**
 * DeployTokenModal — mints a pump.fun token from the current project brief.
 *
 * Flow:
 *   1. Confirmation card. Explains: real mainnet tx, ~0.02 SOL, no reversal.
 *   2. Prepare: POST /api/pump/prepare-create. The server picks the mint,
 *      test-runs the tx and returns it unsigned.
 *   3. Sign: the user wallet signs first via useSolanaSigner (Phantom warns
 *      when it doesn't), then POST /api/pump/cosign adds the mint's signature.
 *   4. Broadcast + confirm on mainnet.
 *   5. On success:
 *        - report the mint to the caller (onSuccess), which saves it
 *        - sync to Redis mirror so <slug>.solborn.xyz updates
 *        - show link to pump.fun/coin/<mint>
 *
 * The server generates the mint keypair, signs once and drops it; the
 * browser never holds a mint key.
 * If the tx fails after signing, no state changes anywhere.
 */

import { useState } from 'react'
import { accentButton, outlineButton } from './styles'
import {
  Connection,
  VersionedTransaction,
  clusterApiUrl,
} from '@solana/web3.js'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { SUBDOMAIN_AUTH_TTL_MS, signSubdomainAuth, type SubdomainAuth } from '@/lib/subdomain-auth'
import { BETA_FREE_LAUNCHES, chargedFeeSol, launchFeeSol } from '@/lib/launch-fee'
import { useSbornHolder } from '@/lib/hooks/useSbornHolder'
import { kitErrorMessage, postJson } from '@/lib/kit-api'
import { isMintAddress } from '@/lib/mint-address'
import { hasValidSignature } from '@/lib/pump/verify-signature'
import type { ProductMirror } from '@/lib/redis'
import type { GeneratedProject } from '@/lib/types'

interface DeployTokenModalProps {
  project: GeneratedProject
  subdomain: string
  /** False when the address still has to be claimed; the deploy claims it first. */
  claimed: boolean
  /** The address now belongs to the wallet. saved is false when its page did not save. */
  onClaimed: (saved: boolean) => void
  /** Public mirror to write for a given project state, before and after the deploy. */
  mirrorFor: (project: GeneratedProject) => ProductMirror
  onClose: () => void
  /** synced is false when the coin is live but its page still shows the pre-deploy state. */
  onSuccess: (mintAddress: string, pumpFunUrl: string, synced: boolean) => void
}

type FlowState =
  | { kind: 'confirm' }
  | { kind: 'preparing' }
  | { kind: 'signing' }
  | { kind: 'broadcasting' }
  | { kind: 'confirming'; signature: string }
  | { kind: 'done'; mintAddress: string; signature: string; pumpFunUrl: string }
  /** The server says this slug's coin already exists; no second deploy is offered. */
  | { kind: 'already-live'; mintAddress: string; pumpFunUrl: string }
  | { kind: 'error'; message: string }

// pump.fun coins have 6 decimals. Raw token amount from the SDK includes
// them, so divide when we surface a "human" figure.
const TOKEN_DECIMALS = 6

const DEV_BUY_PRESETS: { sol: number; label: string }[] = [
  { sol: 0, label: 'Fair' },
  { sol: 0.05, label: '0.05 SOL' },
  { sol: 0.1, label: '0.1 SOL' },
  { sol: 0.5, label: '0.5 SOL' },
]

// Rough approximation of "network fee for the create tx". pump.fun's create
// is ~0.02 SOL, buy adds a small extra. Shown to the user so the total isn't
// a surprise; not used for the actual transaction.
const CREATE_FEE_SOL = 0.02

const CLIENT_RPC =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET) ||
  clusterApiUrl('mainnet-beta')

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const fromBase64 = (text: string) => VersionedTransaction.deserialize(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)))

/** Get the mint's signature. Asks twice when the answer is lost: the server repeats itself. */
async function cosign(subdomain: string, tx: VersionedTransaction): Promise<{ tx: VersionedTransaction } | { message: string }> {
  const body = JSON.stringify({ subdomain, txBase64: toBase64(tx.serialize()) })
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('/api/pump/cosign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      const answer = (await res.json()) as { txBase64?: string; error?: string }
      if (res.ok && answer.txBase64) return { tx: fromBase64(answer.txBase64) }
      return { message: kitErrorMessage(answer.error ?? `http-${res.status}`) }
    } catch (e) {
      console.warn('[deploy] cosign failed', e)
    }
  }
  return { message: 'Couldn’t reach SolBorn to finish the launch. Nothing was sent or charged. Try again.' }
}

export function DeployTokenModal({
  mirrorFor,
  project,
  subdomain,
  claimed,
  onClaimed,
  onClose,
  onSuccess,
}: DeployTokenModalProps) {
  const [state, setState] = useState<FlowState>({ kind: 'confirm' })
  const [devBuySol, setDevBuySol] = useState<number>(0.05)
  const [receivedTokens, setReceivedTokens] = useState<string | null>(null)
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const ticker = project.memecoinBrief?.ticker?.toUpperCase() ?? ''
  // Shown before signing; the server makes the final call when it builds the tx.
  const { isHolder } = useSbornHolder()
  const feeSol = chargedFeeSol(isHolder)
  const totalCostSol = CREATE_FEE_SOL + feeSol + devBuySol

  const inFlight = ['preparing', 'signing', 'broadcasting', 'confirming'].includes(state.kind)

  async function handleDeploy() {
    if (!signer.connected || !signer.publicKey || !signer.signTransaction) {
      setState({ kind: 'error', message: 'Connect a wallet first.' })
      return
    }

    setState({ kind: 'preparing' })

    // The server reads name+ticker+description from the Redis mirror. If the
    // owner edited any of those since the last Republish, the mirror is stale
    // and prepare-create would either fail (ticker-missing) or bake the OLD
    // metadata into the mint. So save the page first, and stop if that fails.
    // One wallet signature (valid for 5 min) authorises the claim, the sync,
    // the prepare-create call and the sync after the deploy. prepare-create
    // refuses to build a transaction without it, so a declined signature stops here.
    let syncAuth: SubdomainAuth
    try {
      syncAuth = await signSubdomainAuth(signer, 'sync', subdomain)
    } catch (e) {
      console.warn('[deploy] signature declined', e)
      setState({ kind: 'error', message: 'The wallet did not sign. Nothing was sent.' })
      return
    }

    const page = { subdomain, ownerWallet: signer.walletAddress, mirror: mirrorFor(project), auth: syncAuth }
    let saved = false
    if (!claimed) {
      const res = await postJson('/api/subdomain/claim', page)
      if (!res.ok && res.error !== 'mirror-write-failed') {
        setState({ kind: 'error', message: `${kitErrorMessage(res.error, res.retryInMs)} Nothing was charged.` })
        return
      }
      saved = res.ok
      onClaimed(saved)
    }
    if (!saved) {
      const res = await postJson('/api/subdomain/sync', page)
      if (!res.ok) {
        setState({
          kind: 'error',
          message: `Your coin page did not save, so the launch stopped. ${kitErrorMessage(res.error, res.retryInMs)} Nothing was charged.`,
        })
        return
      }
    }

    let prepared: {
      txBase64: string
      mintPubkey: string
      blockhash: string
      lastValidBlockHeight: number
      estimatedTokens: string | null
    }
    try {
      const res = await fetch('/api/pump/prepare-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subdomain,
          userPubkey: signer.publicKey.toBase58(),
          devBuySol,
          auth: syncAuth,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        if (err.error === 'already-deployed' && isMintAddress(err.mint)) {
          const existingUrl = `https://pump.fun/coin/${err.mint}`
          setState({ kind: 'already-live', mintAddress: err.mint, pumpFunUrl: existingUrl })
          // recorded: the server wrote the address onto the public page.
          onSuccess(err.mint, existingUrl, err.recorded === true)
          return
        }
        const reason =
          err.error === 'treasury-not-configured'
            ? 'Deploys are paused: the fee wallet is not configured on the server.'
            : err.error === 'deploy-pending'
              ? kitErrorMessage('deploy-pending', typeof err.retryInMs === 'number' ? err.retryInMs : undefined)
              : `Preparation failed: ${kitErrorMessage(typeof err.error === 'string' ? err.error : `http-${res.status}`)}`
        setState({ kind: 'error', message: reason })
        return
      }
      prepared = await res.json()
      if (!isMintAddress(prepared.mintPubkey)) throw new Error('server returned no mint')
      setReceivedTokens(prepared.estimatedTokens)
    } catch (e) {
      setState({
        kind: 'error',
        message: `Network error preparing tx: ${e instanceof Error ? e.message : 'unknown'}`,
      })
      return
    }

    setState({ kind: 'signing' })

    let signedTx: VersionedTransaction
    try {
      signedTx = await signer.signTransaction(fromBase64(prepared.txBase64))
    } catch (e) {
      setState({
        kind: 'error',
        message: `Signing cancelled or failed: ${e instanceof Error ? e.message : 'unknown'}`,
      })
      return
    }

    setState({ kind: 'broadcasting' })

    // The mint signs what the wallet returned, which may carry safety checks the wallet added.
    const cosigned = await cosign(subdomain, signedTx)
    if ('message' in cosigned) {
      setState({ kind: 'error', message: cosigned.message })
      return
    }
    signedTx = cosigned.tx
    if (!hasValidSignature(signedTx, prepared.mintPubkey)) {
      setState({ kind: 'error', message: 'The launch came back unsigned. Nothing was sent. Try again.' })
      return
    }

    const connection = new Connection(CLIENT_RPC, 'confirmed')
    let signature: string
    try {
      signature = await connection.sendRawTransaction(signedTx.serialize(), {
        skipPreflight: false,
        maxRetries: 3,
      })
    } catch (e) {
      setState({
        kind: 'error',
        message: `Broadcast failed: ${e instanceof Error ? e.message : 'unknown'}`,
      })
      return
    }

    setState({ kind: 'confirming', signature })

    try {
      const confirmation = await connection.confirmTransaction(
        {
          signature,
          blockhash: prepared.blockhash,
          lastValidBlockHeight: prepared.lastValidBlockHeight,
        },
        'confirmed',
      )
      if (confirmation.value.err) {
        setState({
          kind: 'error',
          message: `Transaction failed on-chain: ${JSON.stringify(confirmation.value.err)}`,
        })
        return
      }
    } catch (e) {
      // The wait failed (timeout, RPC hiccup), not necessarily the transaction.
      // Ask the chain directly before telling the user anything went wrong.
      let landed = false
      try {
        const { value } = await connection.getSignatureStatus(signature, {
          searchTransactionHistory: true,
        })
        if (value?.err) {
          setState({
            kind: 'error',
            message: `Transaction failed on-chain: ${JSON.stringify(value.err)}`,
          })
          return
        }
        landed =
          value?.confirmationStatus === 'confirmed' || value?.confirmationStatus === 'finalized'
      } catch (statusErr) {
        console.warn('[deploy] signature status check failed', statusErr)
      }
      if (!landed) {
        setState({
          kind: 'error',
          message: `Confirmation timed out: ${e instanceof Error ? e.message : 'unknown'}. Check tx ${signature} on Solscan before trying again.`,
        })
        return
      }
    }

    const mintAddress = prepared.mintPubkey
    const pumpFunUrl = `https://pump.fun/coin/${mintAddress}`

    // Best-effort mirror sync. If it fails the coin is still live; the caller shows a Republish button.
    let synced = false
    try {
      const updatedProject = {
        ...project,
        memecoinBrief: {
          ...(project.memecoinBrief ?? {
            ticker: ticker || project.name.slice(0, 6),
            vibe: '',
            targetCommunity: '',
            lore: '',
            edge: '',
          }),
          contractAddress: mintAddress,
          pumpFunUrl,
        },
      }
      // Re-sign if the earlier signature is about to expire (slow confirmation).
      if (Date.now() - syncAuth.issuedAt > SUBDOMAIN_AUTH_TTL_MS - 60_000) {
        syncAuth = await signSubdomainAuth(signer, 'sync', subdomain)
      }
      const syncRes = await fetch('/api/subdomain/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subdomain,
          ownerWallet: signer.walletAddress,
          mirror: mirrorFor(updatedProject),
          auth: syncAuth,
        }),
      })
      // The server only accepts the address it recorded for this deploy; check it did.
      const syncBody = (await syncRes.json().catch(() => ({}))) as { contractAddress?: unknown }
      synced = syncRes.ok && syncBody.contractAddress === mintAddress
    } catch (e) {
      console.warn('[deploy] mirror sync failed', e)
    }

    setState({ kind: 'done', mintAddress, signature, pumpFunUrl })
    onSuccess(mintAddress, pumpFunUrl, synced)
  }

  const close = () => (inFlight ? null : onClose())

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center px-3 py-4 sm:items-center sm:px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deploy-title"
    >
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={close}
        className="absolute inset-0 bg-[#0A0A0A]/60"
      />

      <div className="relative max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto border-[1.5px] border-[#0A0A0A] bg-white text-[#0A0A0A]">
        <div className="flex items-center justify-between gap-4 border-b border-[#DADADA] px-5 py-4">
          <h2 id="deploy-title" className="m-0 text-lg font-extrabold leading-tight">
            Deploy ${ticker} on pump.fun
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={inFlight}
            aria-label="Close"
            className="px-2 text-2xl leading-none text-[#555555] hover:text-[#0A0A0A] disabled:opacity-30"
          >
            ×
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {state.kind === 'confirm' && (
            <>
              <p className="m-0 border-l-[3px] border-[#0A0A0A] pl-3 text-sm leading-relaxed">
                Real Solana mainnet transaction. Once confirmed the coin is permanent: it cannot be
                renamed or undone, and your wallet becomes the coin creator.
              </p>

              <dl className="m-0 space-y-2 border-y border-[#DADADA] py-4">
                <Row label="Name" value={project.name} />
                <Row label="Ticker" value={`$${ticker}`} />
                <Row label="Metadata" value={`solborn.xyz/api/pump/metadata/${subdomain}`} mono />
                <Row label="Wallet" value={signer.walletAddress ?? '(not connected)'} mono />
              </dl>

              <fieldset className="m-0 border-0 p-0">
                <legend className="text-sm font-bold">Dev-buy</legend>
                <p className="m-0 mt-1 text-xs text-[#555555]">
                  Buy your own coin in the same transaction.
                </p>
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {DEV_BUY_PRESETS.map((p) => {
                    const active = devBuySol === p.sol
                    return (
                      <button
                        key={p.sol}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDevBuySol(p.sol)}
                        className={`min-h-11 border-[1.5px] px-2 text-xs font-bold ${
                          active
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                            : 'border-[#DADADA] bg-white text-[#0A0A0A] hover:border-[#0A0A0A]'
                        }`}
                      >
                        {p.label}
                      </button>
                    )
                  })}
                </div>
                <p className="m-0 mt-3 text-xs leading-relaxed text-[#555555]">
                  Fair means no dev-buy: no dev bag, all supply on the curve. Any other option
                  spends that SOL to buy ${ticker} in the same transaction, so the coin starts with
                  liquidity and you hold the first bag.
                </p>
              </fieldset>

              <dl className="m-0 space-y-2 border-t border-[#DADADA] pt-4">
                <Row label="pump.fun create, about" value={`${CREATE_FEE_SOL} SOL`} />
                <Row
                  label={
                    BETA_FREE_LAUNCHES
                      ? 'SolBorn fee (free during beta)'
                      : isHolder
                      ? 'SolBorn fee ($SBORN holder price)'
                      : `SolBorn fee (${launchFeeSol(true)} SOL for $SBORN holders)`
                  }
                  value={`${feeSol} SOL`}
                />
                {devBuySol > 0 && <Row label="Dev-buy" value={`${devBuySol} SOL`} />}
                <Row label="Total, about" value={`${Number(totalCostSol.toFixed(3))} SOL`} strong />
              </dl>

              <p className="m-0 text-xs leading-relaxed text-[#555555]">
                Your wallet usually asks twice: first a free message that saves your coin page,
                then the transaction. We never see your keys. The coin&apos;s mint key is made for
                this one transaction and thrown away, so the coin can only be created by this exact
                transaction.
              </p>

              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={onClose} className={outlineButton}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeploy}
                  disabled={!signer.connected}
                  className={accentButton}
                >
                  {signer.connected ? `Deploy $${ticker}` : 'Connect a wallet first'}
                </button>
              </div>
            </>
          )}

          {inFlight && <ProgressBlock state={state} />}

          {state.kind === 'error' && (
            <>
              <p
                role="alert"
                className="m-0 border-l-[3px] border-[#B42318] pl-3 text-sm font-bold leading-relaxed text-[#B42318]"
              >
                {state.message}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={onClose} className={outlineButton}>
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => setState({ kind: 'confirm' })}
                  className={outlineButton}
                >
                  Try again
                </button>
              </div>
            </>
          )}

          {state.kind === 'already-live' && (
            <>
              <div className="border-l-[3px] border-[#1F4BFF] pl-3">
                <p className="m-0 text-base font-extrabold">This coin is already live</p>
                <p className="m-0 mt-1 break-all font-mono text-xs text-[#555555]">
                  {state.mintAddress}
                </p>
                <p className="m-0 mt-2 text-sm text-[#555555]">
                  An earlier deploy went through. Nothing new was sent or charged.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={state.pumpFunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={accentButton}
                >
                  Open on pump.fun ↗
                </a>
                <button type="button" onClick={onClose} className={outlineButton}>
                  Close
                </button>
              </div>
            </>
          )}

          {state.kind === 'done' && (
            <>
              <div className="border-l-[3px] border-[#1F4BFF] pl-3">
                <p className="m-0 text-base font-extrabold">${ticker} is live on pump.fun</p>
                <p className="m-0 mt-1 break-all font-mono text-xs text-[#555555]">
                  {state.mintAddress}
                </p>
                {receivedTokens && (
                  <p className="m-0 mt-2 text-sm">
                    You bought about <strong>{formatTokenAmount(receivedTokens)}</strong> ${ticker}{' '}
                    in the launch transaction.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={state.pumpFunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={accentButton}
                >
                  Open on pump.fun ↗
                </a>
                <a
                  href={`https://solscan.io/tx/${state.signature}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={outlineButton}
                >
                  View transaction ↗
                </a>
                <button type="button" onClick={onClose} className={outlineButton}>
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Format a raw pump.fun token amount (6 decimals) as a compact "12.4M" style
 * figure. Uses BigInt for the divide because tokens can easily overflow the
 * safe integer range.
 */
function formatTokenAmount(raw: string): string {
  try {
    const divisor = BigInt(10) ** BigInt(TOKEN_DECIMALS)
    const whole = BigInt(raw) / divisor
    const n = Number(whole)
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
    return `${n}`
  } catch {
    return raw
  }
}

function Row({
  label,
  value,
  mono,
  strong,
}: {
  label: string
  value: string
  mono?: boolean
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={`text-xs ${strong ? 'font-bold text-[#0A0A0A]' : 'text-[#555555]'}`}>{label}</dt>
      <dd
        className={`m-0 max-w-[65%] truncate text-right tabular-nums ${
          mono ? 'font-mono text-xs' : 'text-sm'
        } ${strong ? 'font-extrabold' : 'font-bold'}`}
        title={value}
      >
        {value}
      </dd>
    </div>
  )
}

const STEP_LABELS: Record<string, string> = {
  preparing: 'Preparing the transaction',
  signing: 'Waiting for your wallet',
  broadcasting: 'Sending to mainnet',
  confirming: 'Waiting for confirmation',
}

function ProgressBlock({ state }: { state: FlowState }) {
  const label = STEP_LABELS[state.kind] ?? 'Working'
  return (
    <div className="space-y-3 py-2" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-[#1F4BFF] border-t-transparent"
        />
        <p className="m-0 text-sm font-bold">{label}…</p>
      </div>
      {state.kind === 'confirming' && (
        <p className="m-0 truncate font-mono text-xs text-[#555555]">tx: {state.signature}</p>
      )}
      <p className="m-0 text-xs leading-relaxed text-[#555555]">
        Don&apos;t close this window. Confirmation usually takes 10–20 seconds on mainnet.
      </p>
    </div>
  )
}
