'use client'

/**
 * DeployTokenModal — mints a pump.fun token from the current project brief.
 *
 * Flow:
 *   1. Confirmation card. Explains: real mainnet tx, ~0.02 SOL, no reversal.
 *   2. Prepare: POST /api/pump/prepare-create. The server picks the mint and
 *      returns the tx already signed by the mint keypair.
 *   3. Sign: the user wallet adds the fee payer signature via useSolanaSigner
 *   4. Broadcast + confirm on mainnet.
 *   5. On success:
 *        - report the mint to the caller (onSuccess), which saves it
 *        - sync to Redis mirror so <slug>.solborn.xyz updates
 *        - show link to pump.fun/coin/<mint>
 *
 * The server generates the mint keypair, signs for it and drops it; the
 * browser never holds a mint key.
 * If the tx fails after signing, no state changes anywhere.
 */

import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Check, ExternalLink, Loader2, Rocket, X } from 'lucide-react'
import {
  Connection,
  VersionedTransaction,
  clusterApiUrl,
} from '@solana/web3.js'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { SUBDOMAIN_AUTH_TTL_MS, signSubdomainAuth, type SubdomainAuth } from '@/lib/subdomain-auth'
import { launchFeeSol } from '@/lib/launch-fee'
import { useSbornHolder } from '@/lib/hooks/useSbornHolder'
import { kitErrorMessage } from '@/lib/kit-api'
import { isMintAddress } from '@/lib/mint-address'
import type { ProductMirror } from '@/lib/redis'
import type { GeneratedProject } from '@/lib/types'

interface DeployTokenModalProps {
  project: GeneratedProject
  subdomain: string
  /** Public mirror to write for a given project state, before and after the deploy. */
  mirrorFor: (project: GeneratedProject) => ProductMirror
  onClose: () => void
  /** synced is false when the coin is live but its page still shows the pre-deploy state. */
  onSuccess: (mintAddress: string, pumpFunUrl: string, synced: boolean) => void
  accentColor?: string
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

export function DeployTokenModal({
  mirrorFor,
  project,
  subdomain,
  onClose,
  onSuccess,
  accentColor = '#8b5cf6',
}: DeployTokenModalProps) {
  const [state, setState] = useState<FlowState>({ kind: 'confirm' })
  const [devBuySol, setDevBuySol] = useState<number>(0.05)
  const [receivedTokens, setReceivedTokens] = useState<string | null>(null)
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const ticker = project.memecoinBrief?.ticker?.toUpperCase() ?? ''
  // Shown before signing; the server makes the final call when it builds the tx.
  const { isHolder } = useSbornHolder()
  const feeSol = launchFeeSol(isHolder)
  const totalCostSol = CREATE_FEE_SOL + feeSol + devBuySol

  const inFlight = ['preparing', 'signing', 'broadcasting', 'confirming'].includes(state.kind)

  async function handleDeploy() {
    if (!signer.connected || !signer.publicKey || !signer.signTransaction) {
      setState({ kind: 'error', message: 'Connect a wallet first (Phantom or Privy).' })
      return
    }

    setState({ kind: 'preparing' })

    // The server reads name+ticker+description from the Redis mirror. If the
    // owner edited any of those since the last Republish, the mirror is stale
    // and prepare-create would either fail (ticker-missing) or bake the OLD
    // metadata into the mint. Sync first, ignore errors (best-effort — if the
    // caller isn't the owner, sync 403s but prepare-create still works when
    // the mirror already has a ticker).
    // One wallet signature authorises the sync; it is reused after the deploy
    // (valid for 5 min). If the user declines, skip the syncs and carry on.
    let syncAuth: SubdomainAuth | null = null
    try {
      syncAuth = await signSubdomainAuth(signer, 'sync', subdomain)
    } catch (e) {
      console.warn('[deploy] sync signature declined, skipping mirror sync', e)
    }

    try {
      if (syncAuth) await fetch('/api/subdomain/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subdomain,
          ownerWallet: signer.walletAddress,
          mirror: mirrorFor(project),
          auth: syncAuth,
        }),
      })
    } catch (e) {
      console.warn('[deploy] pre-deploy mirror sync failed, continuing', e)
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
      const raw = Uint8Array.from(atob(prepared.txBase64), (c) => c.charCodeAt(0))
      // The server generated the mint and already signed for it; the wallet
      // adds the fee payer's signature and must keep the mint's.
      const tx = VersionedTransaction.deserialize(raw)
      signedTx = await signer.signTransaction(tx)
      if (!hasSignature(signedTx, prepared.mintPubkey)) {
        throw new Error('the wallet removed the coin signature; nothing was sent')
      }
    } catch (e) {
      setState({
        kind: 'error',
        message: `Signing cancelled or failed: ${e instanceof Error ? e.message : 'unknown'}`,
      })
      return
    }

    setState({ kind: 'broadcasting' })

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
      if (!syncAuth || Date.now() - syncAuth.issuedAt > SUBDOMAIN_AUTH_TTL_MS - 60_000) {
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

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-3 sm:px-6 py-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      aria-modal="true"
      role="dialog"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={() => (inFlight ? null : onClose())}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />

      <motion.div
        initial={{ y: 20, opacity: 0, scale: 0.97 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="relative w-full max-w-lg rounded-2xl"
        style={{
          background: 'rgba(15,15,20,0.96)',
          backdropFilter: 'blur(16px)',
          border: `1px solid ${accentColor}40`,
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div className="flex items-center gap-2">
            <Rocket size={16} style={{ color: accentColor }} />
            <h2 className="text-base font-semibold text-zinc-100">
              Deploy ${ticker} on pump.fun
            </h2>
          </div>
          <button
            onClick={() => (inFlight ? null : onClose())}
            disabled={inFlight}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/5 transition-colors disabled:opacity-30"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {state.kind === 'confirm' && (
            <>
              <div
                className="flex gap-3 p-4 rounded-xl"
                style={{
                  background: 'rgba(245,158,11,0.06)',
                  border: '1px solid rgba(245,158,11,0.25)',
                }}
              >
                <AlertTriangle size={18} className="text-amber-300 flex-shrink-0 mt-0.5" />
                <div className="text-[13px] text-amber-100 leading-relaxed">
                  Real Solana mainnet transaction. Fee is roughly 0.02 SOL. Once confirmed the
                  mint is permanent, cannot be renamed, and you become the coin creator.
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-2">
                <Row label="Name" value={project.name} />
                <Row label="Ticker" value={`$${ticker}`} accent={accentColor} />
                <Row label="Metadata" value={`solborn.xyz/api/pump/metadata/${subdomain}`} mono />
                <Row label="Wallet" value={signer.walletAddress ?? '(not connected)'} mono />
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Dev-buy
                  </span>
                  <span className="text-[10px] text-zinc-600">
                    buy your own coin in the same tx
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {DEV_BUY_PRESETS.map((p) => {
                    const active = devBuySol === p.sol
                    return (
                      <button
                        key={p.sol}
                        type="button"
                        onClick={() => setDevBuySol(p.sol)}
                        className="rounded-lg px-2 py-2 text-xs font-semibold transition-colors"
                        style={{
                          background: active
                            ? `${accentColor}22`
                            : 'rgba(255,255,255,0.03)',
                          border: active
                            ? `1px solid ${accentColor}77`
                            : '1px solid rgba(255,255,255,0.06)',
                          color: active ? accentColor : 'rgb(212,212,216)',
                        }}
                      >
                        {p.label}
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500">
                    {isHolder
                      ? 'SolBorn fee ($SBORN holder price)'
                      : `SolBorn fee (${launchFeeSol(true)} SOL for $SBORN holders)`}
                  </span>
                  <span className="text-sm text-zinc-300 tabular-nums">
                    {feeSol} SOL
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-white/[0.05]">
                  <span className="text-[11px] text-zinc-500">Total cost</span>
                  <span className="text-sm font-bold text-zinc-100 tabular-nums">
                    ~{totalCostSol.toFixed(2)} SOL
                  </span>
                </div>
                <p className="text-[10px] text-zinc-600 leading-relaxed">
                  Fair = 0 dev-buy (zero devbag, all supply on the curve). Any other option
                  spends that SOL to buy $${ticker} in the same tx, so the coin starts with
                  liquidity and you hold the first bag.
                </p>
              </div>

              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Your wallet signs once. We do not touch your keys. The coin&apos;s mint key is made
                for this one transaction and thrown away, so the coin can only be created with
                this exact transaction.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-sm text-zinc-400 hover:text-zinc-200 hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeploy}
                  disabled={!signer.connected}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-transform disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02]"
                  style={{
                    background: `linear-gradient(135deg, ${accentColor}, ${accentColor}cc)`,
                  }}
                >
                  <Rocket className="w-4 h-4" />
                  {signer.connected ? `Deploy $${ticker}` : 'Connect wallet first'}
                </button>
              </div>
            </>
          )}

          {inFlight && (
            <ProgressBlock state={state} accentColor={accentColor} />
          )}

          {state.kind === 'error' && (
            <>
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-sm text-rose-200 leading-relaxed">
                {state.message}
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-sm text-zinc-400 hover:text-zinc-200 hover:bg-white/5 transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => setState({ kind: 'confirm' })}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-zinc-100 border border-white/10 bg-white/[0.05] hover:bg-white/[0.08] transition-colors"
                >
                  Try again
                </button>
              </div>
            </>
          )}

          {state.kind === 'already-live' && (
            <>
              <div
                className="rounded-xl p-4 flex items-start gap-3"
                style={{
                  background: `${accentColor}10`,
                  border: `1px solid ${accentColor}55`,
                }}
              >
                <Check size={20} style={{ color: accentColor }} className="flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-100 mb-1">This coin is already live</p>
                  <p className="text-[11px] font-mono text-zinc-400 break-all">{state.mintAddress}</p>
                  <p className="text-[11px] text-zinc-400 mt-2">
                    An earlier deploy went through. Nothing new was sent or charged.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={state.pumpFunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white"
                  style={{
                    background: `linear-gradient(135deg, ${accentColor}, ${accentColor}cc)`,
                  }}
                >
                  Open on pump.fun
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-sm text-zinc-400 hover:text-zinc-200 hover:bg-white/5 transition-colors"
                >
                  Close
                </button>
              </div>
            </>
          )}

          {state.kind === 'done' && (
            <>
              <div
                className="rounded-xl p-4 flex items-start gap-3"
                style={{
                  background: `${accentColor}10`,
                  border: `1px solid ${accentColor}55`,
                }}
              >
                <Check size={20} style={{ color: accentColor }} className="flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-100 mb-1">
                    ${ticker} is live on pump.fun
                  </p>
                  <p className="text-[11px] font-mono text-zinc-400 truncate">
                    {state.mintAddress}
                  </p>
                  {receivedTokens && (
                    <p className="text-[11px] text-zinc-300 mt-2">
                      you bought ~
                      <span className="font-bold" style={{ color: accentColor }}>
                        {formatTokenAmount(receivedTokens)}
                      </span>{' '}
                      ${ticker} in the launch tx
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={state.pumpFunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white"
                  style={{
                    background: `linear-gradient(135deg, ${accentColor}, ${accentColor}cc)`,
                  }}
                >
                  Open on pump.fun
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={`https://solscan.io/tx/${state.signature}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-zinc-200 border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition-colors"
                >
                  View tx
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-sm text-zinc-400 hover:text-zinc-200 hover:bg-white/5 transition-colors"
                >
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

/** True when `signer` is a required signer of the transaction and its signature slot is filled. */
function hasSignature(tx: VersionedTransaction, signer: string): boolean {
  const { numRequiredSignatures } = tx.message.header
  const index = tx.message.staticAccountKeys
    .slice(0, numRequiredSignatures)
    .findIndex((k) => k.toBase58() === signer)
  const sig = index >= 0 ? tx.signatures[index] : undefined
  return Boolean(sig && sig.some((b) => b !== 0))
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
  accent,
  mono,
}: {
  label: string
  value: string
  accent?: string
  mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] uppercase tracking-wider text-zinc-500">{label}</span>
      <span
        className={`text-sm font-semibold truncate ${mono ? 'font-mono text-[12px]' : ''}`}
        style={{ color: accent ?? '#fafafa', maxWidth: '65%' }}
        title={value}
      >
        {value}
      </span>
    </div>
  )
}

const STEP_LABELS: Record<string, string> = {
  preparing: 'Preparing transaction',
  signing: 'Waiting for wallet signature',
  broadcasting: 'Broadcasting to mainnet',
  confirming: 'Waiting for confirmation',
}

function ProgressBlock({ state, accentColor }: { state: FlowState; accentColor: string }) {
  const label = STEP_LABELS[state.kind] ?? 'Working'
  return (
    <div className="space-y-3 py-2">
      <div className="flex items-center gap-3">
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: accentColor }} />
        <p className="text-sm text-zinc-100">{label}...</p>
      </div>
      {state.kind === 'confirming' && (
        <p className="text-[11px] font-mono text-zinc-500 truncate">tx: {state.signature}</p>
      )}
      <p className="text-[11px] text-zinc-600 leading-relaxed">
        Do not close this window. Confirmation usually takes 10-20 seconds on mainnet.
      </p>
    </div>
  )
}
