'use client'

/**
 * Launch first, with the wallet buttons inside it until one is connected; the
 * wallet and the page address follow. Launching claims the address on the
 * way; saving the page without launching is optional. Every step that writes
 * anything asks the wallet to sign first.
 */

import { useEffect, useState } from 'react'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { claimKit, kitErrorMessage, syncKit } from '@/lib/kit-api'
import { countOnce } from '@/lib/funnel-client'
import { useKitStore } from '@/lib/kit-store'
import { coinPageUrl, kitMirror, kitProject, suggestSubdomain, threadAsText, type Kit } from '@/lib/kit'
import { BETA_FREE_LAUNCHES, LAUNCH_FEE_SOL } from '@/lib/launch-fee'
import { isMintAddress, pumpFunCoinUrl } from '@/lib/mint-address'
import { DeployTokenModal } from '@/components/kit/DeployTokenModal'
import { ConnectWallet } from './ConnectWallet'
import { CopyButton } from './CopyButton'
import { outlineButton, solidButton } from './styles'

const stepTitle = 'text-sm font-medium text-[#555555]'

export function PublishPanel({ kit }: { kit: Kit }) {
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const setKitState = useKitStore((s) => s.setKitState)
  const [slug, setSlug] = useState(() => kit.subdomain ?? suggestSubdomain(kit.brief.ticker))
  const [busy, setBusy] = useState<'claim' | 'sync' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deployOpen, setDeployOpen] = useState(false)
  /** Set when Republish saved the page but the server kept a different address. */
  const [mismatch, setMismatch] = useState<{ serverCa: string; sentAt: number } | null>(null)

  const wallet = signer.walletAddress
  const claimed = Boolean(kit.subdomain)
  const live = Boolean(kit.contractAddress)
  // Built from the address only; a stored pumpFunUrl is never used as a link.
  const pumpHref = pumpFunCoinUrl(kit.contractAddress)
  const wrongWallet = Boolean(claimed && wallet && kit.ownerWallet && wallet !== kit.ownerWallet)
  const stale = claimed && kit.updatedAt > (kit.syncedAt ?? 0)
  const pageUrl = kit.subdomain ? coinPageUrl(kit.subdomain) : null
  const briefOk = /^[A-Z0-9]{2,10}$/.test(kit.brief.ticker) && kit.brief.name.trim().length > 0

  const slugOk = claimed || slug.length >= 3
  const address = kit.subdomain ?? slug

  // Launch funnel: a wallet was connected on a kit that isn't live yet.
  useEffect(() => {
    if (wallet && !live) countOnce('wallet')
  }, [wallet, live])

  async function claim() {
    setBusy('claim')
    setError(null)
    const sentAt = Date.now()
    const res = await claimKit(signer, kit, slug)
    setBusy(null)
    if (res.ok) {
      setKitState(kit.id, { subdomain: slug, ownerWallet: wallet ?? undefined, syncedAt: sentAt })
    } else if (res.error === 'mirror-write-failed') {
      setKitState(kit.id, { subdomain: slug, ownerWallet: wallet ?? undefined, syncedAt: 0 })
      setError('The address is yours, but the page did not save. Press Republish.')
    } else {
      setError(kitErrorMessage(res.error))
    }
  }

  async function republish() {
    setBusy('sync')
    setError(null)
    setMismatch(null)
    const sentAt = Date.now()
    const res = await syncKit(signer, kit)
    setBusy(null)
    if (!res.ok) {
      setError(kitErrorMessage(res.error, res.retryInMs))
      return
    }
    const serverCa = res.value.contractAddress
    if (kit.contractAddress && serverCa !== kit.contractAddress) {
      // The server did not accept this kit's address: keep the kit stale.
      if (isMintAddress(serverCa)) {
        // The page shows another valid address: offer to take it.
        setError(kitErrorMessage('address-mismatch'))
        setMismatch({ serverCa, sentAt })
      } else {
        // The page has no address yet. Never clear the local one from here.
        setError(kitErrorMessage('address-not-shown'))
      }
      return
    }
    if (!kit.contractAddress && isMintAddress(serverCa)) {
      // The server recorded a deploy this device missed.
      setKitState(kit.id, { syncedAt: sentAt, contractAddress: serverCa, pumpFunUrl: pumpFunCoinUrl(serverCa) ?? undefined })
      return
    }
    setKitState(kit.id, { syncedAt: sentAt })
  }

  /** Take the valid address the page shows; it replaces, never clears, the local one. */
  function adoptServerAddress() {
    if (!mismatch) return
    const { serverCa, sentAt } = mismatch
    setKitState(kit.id, { contractAddress: serverCa, pumpFunUrl: pumpFunCoinUrl(serverCa) ?? undefined, syncedAt: sentAt })
    setMismatch(null)
    setError(null)
  }

  return (
    <aside id="launch" className="scroll-mt-4 flex flex-col gap-8 border-t-[1.5px] border-[#0A0A0A] pt-10" aria-label="Publish">
      <div className="flex flex-col gap-3">
        <h2 className={stepTitle}>(Launch)</h2>
        {live ? (
          <div className="flex flex-col gap-3">
            <div className="flex min-h-[60px] items-center justify-between gap-4 bg-[#6B2FD9] pl-5 text-white">
              <div className="min-w-0">
                <div className="text-xs text-[#F1EAFD]">Contract address</div>
                <div className="truncate font-bold">{kit.contractAddress}</div>
              </div>
              <CopyButton text={kit.contractAddress ?? ''} className="min-h-[60px] flex-none bg-[#0A0A0A] px-5 font-bold text-white" />
            </div>
            {pumpHref && (
              <a href={pumpHref} className={solidButton} target="_blank" rel="noopener">
                Open on pump.fun
              </a>
            )}
            {kit.thread.tweets.length > 0 && (
              <CopyButton text={threadAsText(kit.thread)} label="Copy the thread for X" className={outlineButton} />
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4 bg-[#6B2FD9] p-6 text-white">
            {!wallet && (
              <p className="text-xl font-extrabold leading-tight tracking-[-0.02em]">
                {kit.brief.ticker ? `Connect to launch $${kit.brief.ticker}` : 'Connect to launch'}
              </p>
            )}
            <p className="text-[15px] leading-snug">
              {BETA_FREE_LAUNCHES
                ? 'About 0.02 SOL to pump.fun, plus a dev-buy if you want one. SolBorn is free during beta.'
                : `About 0.02 SOL to pump.fun, the ${LAUNCH_FEE_SOL} SOL SolBorn fee, and a dev-buy if you want one.`}{' '}
              You see the total before you sign.
            </p>
            {wallet ? (
              <button
                type="button"
                className="min-h-[52px] bg-[#0A0A0A] font-bold text-white disabled:opacity-60"
                disabled={!wallet || wrongWallet || !briefOk || !slugOk || busy !== null}
                onClick={() => {
                  countOnce('open')
                  setError(null)
                  setDeployOpen(true)
                }}
              >
                {kit.brief.ticker ? `Launch $${kit.brief.ticker} on pump.fun` : 'Launch on pump.fun'}
              </button>
            ) : (
              <div className="flex flex-col gap-3">
                <ConnectWallet />
                <p className="text-[13px] leading-snug text-[#F1EAFD]">
                  Any Solana wallet works. Don&apos;t have one? Email makes you one; it needs the SOL above in it.
                </p>
              </div>
            )}
            {!briefOk && (
              <p className="text-[13px] text-[#F1EAFD]">Add a name and a 2–10 character ticker first.</p>
            )}
            {!slugOk && <p className="text-[13px] text-[#F1EAFD]">The page address needs at least 3 characters.</p>}
            <ul className="m-0 flex list-none flex-col gap-1.5 border-t border-[#F1EAFD]/40 p-0 pt-4 text-[13px] leading-snug text-[#F1EAFD]">
              <li>You sign in your own wallet. SolBorn never sees your keys.</li>
              <li>The coin&apos;s mint key is made for this one transaction and thrown away.</li>
              <li>Once it&apos;s live, the coin&apos;s pet hatches and its house goes up in the village.</li>
            </ul>
          </div>
        )}
      </div>

      {/* Not connected and not live: the wallet buttons are inside the launch block above. */}
      {(wallet || live) && (
        <div className="flex flex-col gap-3">
          <h2 className={stepTitle}>(Wallet)</h2>
          <ConnectWallet />
          {wrongWallet && (
            <p role="alert" className="text-sm font-bold text-[#B42318]">
              This kit was claimed by another wallet. Connect that wallet to publish or deploy.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <h2 className={stepTitle}>(Page address)</h2>
        {claimed && pageUrl ? (
          <>
            <a href={pageUrl} className="break-all text-xl font-bold underline underline-offset-4" target="_blank" rel="noopener">
              {kit.subdomain}.solborn.xyz
            </a>
            {stale && (
              <button
                type="button"
                className={outlineButton}
                disabled={!wallet || wrongWallet || busy !== null}
                onClick={() => void republish()}
              >
                {busy === 'sync' ? 'Waiting for the wallet…' : 'Republish your edits'}
              </button>
            )}
          </>
        ) : (
          <>
            <div className="flex items-baseline border-b-[1.5px] border-[#0A0A0A]">
              <label htmlFor="slug" className="sr-only">Page address</label>
              <input
                id="slug"
                value={slug}
                maxLength={32}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                className="min-h-12 min-w-0 flex-1 border-0 bg-transparent text-lg"
              />
              <span className="text-lg text-[#555555]">.solborn.xyz</span>
            </div>
            <p className="text-[13px] leading-snug text-[#555555]">
              Your coin&apos;s own page. It is saved when you launch. Want it online before that? Save it
              now: your wallet signs a free message.
            </p>
            <button
              type="button"
              className={outlineButton}
              disabled={!wallet || busy !== null || !briefOk || !slugOk}
              onClick={() => void claim()}
            >
              {busy === 'claim' ? 'Waiting for the wallet…' : 'Save the page only'}
            </button>
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm font-bold text-[#B42318]">
          {error}
        </p>
      )}
      {mismatch && (
        <button
          type="button"
          className={outlineButton}
          onClick={adoptServerAddress}
          disabled={busy !== null}
        >
          Use the address on the page
        </button>
      )}

      {deployOpen && !wrongWallet && (
        <DeployTokenModal
          project={kitProject({ ...kit, subdomain: address })}
          subdomain={address}
          claimed={claimed}
          onClaimed={(saved) =>
            setKitState(kit.id, {
              subdomain: address,
              ownerWallet: wallet ?? undefined,
              syncedAt: saved ? Date.now() : 0,
            })
          }
          mirrorFor={(p) => ({ ...kitMirror(kit, wallet ?? ''), project: p })}
          onClose={() => setDeployOpen(false)}
          onSuccess={(mintAddress, pumpFunUrl, synced) =>
            setKitState(kit.id, {
              contractAddress: mintAddress,
              pumpFunUrl,
              deployedAt: Date.now(),
              syncedAt: synced ? Date.now() : 0,
            })
          }
        />
      )}
    </aside>
  )
}
