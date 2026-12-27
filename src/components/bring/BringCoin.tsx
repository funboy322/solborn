'use client'

/**
 * Bring your coin: find it by address, connect the wallet that created it,
 * pick a page address, sign one message. The pet shown is the one the coin
 * will get: its looks come from the page address, its age from the curve.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { TextField } from '@/components/kit/Field'
import { outlineButton, solidButton } from '@/components/kit/styles'
import { PetSprite } from '@/components/pet/PetBits'
import { NO_CREATOR, TAGLINE_MAX, mintFromInput, pumpPictureUrl, type BringPreview } from '@/lib/bring'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { bringCoin, bringErrorMessage, lookUpCoin } from '@/lib/bring-api'
import { coinPageUrl, kitFromMirror, suggestSubdomain, type Kit } from '@/lib/kit'
import { useKitStore } from '@/lib/kit-store'
import { petStage, petVariant, stageLabel } from '@/lib/pet/state'

const label = 'text-sm font-medium text-[#555555]'
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

interface Done {
  subdomain: string
  kit: Kit | null
  pictureRefused: boolean
}

export function BringCoin() {
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const saveKit = useKitStore((s) => s.saveKit)
  const [address, setAddress] = useState('')
  const [coin, setCoin] = useState<BringPreview | null>(null)
  const [slug, setSlug] = useState('')
  const [tagline, setTagline] = useState('')
  const [busy, setBusy] = useState<'look' | 'bring' | null>(null)
  const [error, setError] = useState<{ code: string; text: string } | null>(null)
  const [done, setDone] = useState<Done | null>(null)

  async function find(e: React.FormEvent) {
    e.preventDefault()
    const fail = (code: string) => setError({ code, text: bringErrorMessage(code) })
    setError(null)
    setCoin(null)
    const mint = mintFromInput(address)
    if (!mint) return fail('mint-invalid')
    setBusy('look')
    const res = await lookUpCoin(mint)
    setBusy(null)
    if (!res.ok) return fail(res.error)
    setCoin(res.value)
    setSlug(suggestSubdomain(res.value.ticker))
  }

  async function bring(withoutPicture = false) {
    if (!coin) return
    setBusy('bring')
    setError(null)
    const res = await bringCoin(signer, { mint: coin.mint, subdomain: slug, tagline, withoutPicture })
    setBusy(null)
    if (!res.ok) {
      setError({ code: res.error, text: bringErrorMessage(res.error) })
      return
    }
    const { subdomain, mirror, pictureRefused } = res.value
    const kit = kitFromMirror(subdomain, mirror)
    if (kit) saveKit(kit)
    setDone({ subdomain, kit, pictureRefused })
  }

  if (coin && done) return <Moved coin={coin} done={done} />

  const wallet = signer.walletAddress
  const rightWallet = Boolean(coin && wallet === coin.creator)

  return (
    <div className="pb-24">
      <form
        onSubmit={(e) => void find(e)}
        className="flex flex-wrap items-end gap-x-6 gap-y-4 bg-[#6B2FD9] p-7 text-white"
      >
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
          <label htmlFor="mint" className="text-sm font-medium">
            Contract address or pump.fun link
          </label>
          <input
            id="mint"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            maxLength={200}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-[52px] w-full border-0 border-b-[1.5px] border-white bg-transparent text-lg text-white focus-visible:outline-white"
          />
        </div>
        <button
          type="submit"
          disabled={busy !== null}
          className="min-h-[52px] bg-[#0A0A0A] px-7 text-base font-bold text-white focus-visible:outline-white disabled:opacity-70 max-sm:w-full"
        >
          {busy === 'look' ? 'Reading Solana…' : 'Find my coin'}
        </button>
      </form>

      {error && !coin && (
        <p role="alert" className="mt-5 max-w-[640px] text-base font-bold text-[#B42318]">
          {error.text}
        </p>
      )}

      {coin && (
        <div className="mt-14 flex flex-wrap items-start gap-x-16 gap-y-12">
          <Preview key={coin.mint} coin={coin} slug={coin.subdomain ?? slug} />

          {coin.subdomain ? (
            <div className="flex min-w-0 flex-[1_1_340px] flex-col items-start gap-5 border-t-[1.5px] border-[#0A0A0A] pt-6">
              <p className="m-0 text-xl font-bold">{`$${coin.ticker} already lives here.`}</p>
              <a href={coinPageUrl(coin.subdomain)} className={solidButton}>
                Open its page
              </a>
            </div>
          ) : coin.creator === NO_CREATOR ? (
            <p className="m-0 min-w-0 flex-[1_1_340px] border-t-[1.5px] border-[#0A0A0A] pt-6 text-lg leading-snug">
              This coin is older than pump.fun&apos;s creator records, so there&apos;s no wallet we can check against. It
              can&apos;t move in for now.
            </p>
          ) : (
            <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-9 border-t-[1.5px] border-[#0A0A0A] pt-6">
              <div className="flex flex-col gap-3">
                <h2 className={label}>(1) The creator&apos;s wallet</h2>
                <ConnectWallet />
                {rightWallet ? (
                  <p className="m-0 text-sm leading-snug">This wallet created the coin.</p>
                ) : (
                  <p className="m-0 text-sm leading-snug text-[#3A3A3A]">
                    {wallet ? 'This wallet did not create the coin. ' : ''}
                    pump.fun lists{' '}
                    <a
                      href={`https://solscan.io/account/${coin.creator}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline underline-offset-4"
                    >
                      {short(coin.creator)}
                    </a>{' '}
                    as the creator. Connect that one. If you share creator fees through pump.fun, this may be the shared
                    address, and we can&apos;t check those yet.
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-5">
                <h2 className={label}>(2) Its page</h2>
                <div className="flex items-baseline border-b-[1.5px] border-[#0A0A0A]">
                  <label htmlFor="bring-slug" className="sr-only">
                    Page address
                  </label>
                  <input
                    id="bring-slug"
                    value={slug}
                    maxLength={32}
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    className="min-h-12 min-w-0 flex-1 border-0 bg-transparent text-lg"
                  />
                  <span className="text-lg text-[#555555]">.solborn.xyz</span>
                </div>
                <TextField
                  label="One line about the coin (optional)"
                  value={tagline}
                  maxLength={TAGLINE_MAX}
                  onChange={setTagline}
                />
              </div>

              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className={solidButton}
                  disabled={!rightWallet || slug.length < 3 || busy !== null}
                  onClick={() => void bring()}
                >
                  {busy === 'bring' ? 'Sign in your wallet…' : `Bring $${coin.ticker}`}
                </button>
                {error && (
                  <p role="alert" className="m-0 text-sm font-bold text-[#B42318]">
                    {error.text}
                  </p>
                )}
                {error?.code === 'picture-failed' && (
                  <button type="button" className={outlineButton} disabled={busy !== null} onClick={() => void bring(true)}>
                    Go on without the picture
                  </button>
                )}
                <p className="m-0 text-[13px] leading-snug text-[#555555]">
                  Your wallet shows a text message. It can&apos;t move SOL or tokens.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Two frames of the sprite, as everywhere else. */
function useBlink(): 0 | 1 {
  const [frame, setFrame] = useState<0 | 1>(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setFrame((f) => (f ? 0 : 1)), 600)
    return () => clearInterval(t)
  }, [])
  return frame
}

function Preview({ coin, slug }: { coin: BringPreview; slug: string }) {
  const frame = useBlink()
  const [noPicture, setNoPicture] = useState(false)
  const stage = petStage(true, coin.stats)
  return (
    <div className="min-w-0 flex-[1.4_1_420px]">
      <div className="flex items-end gap-4">
        <div className="aspect-square w-[clamp(150px,24vw,280px)] flex-none border-[1.5px] border-[#0A0A0A] p-5">
          <PetSprite stage={stage} mood="happy" variant={petVariant(slug)} frame={frame} />
        </div>
        {!noPicture && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pumpPictureUrl(coin.mint)}
            alt={`$${coin.ticker} on pump.fun`}
            onError={() => setNoPicture(true)}
            className="aspect-square w-[clamp(72px,10vw,120px)] flex-none object-cover"
          />
        )}
      </div>
      <h2 className="mt-6 text-[clamp(44px,7vw,96px)] font-black uppercase leading-[0.9] tracking-[-0.05em] [overflow-wrap:anywhere]">
        {`$${coin.ticker}`}
      </h2>
      <p className="mt-3 text-lg">{coin.name}</p>
      <p className="mt-1 text-base text-[#3A3A3A]">Its pet: {stageLabel(stage, coin.stats)}.</p>
    </div>
  )
}

function Moved({ coin, done }: { coin: BringPreview; done: Done }) {
  return (
    <div className="flex flex-wrap items-start gap-x-16 gap-y-12 pb-24" role="status">
      <Preview coin={coin} slug={done.subdomain} />
      <div className="flex min-w-0 flex-[1_1_340px] flex-col items-start gap-6 border-t-[1.5px] border-[#0A0A0A] pt-6">
        <p className="m-0 text-[clamp(28px,3.6vw,48px)] font-extrabold leading-none tracking-[-0.03em]">It moved in.</p>
        <a href={coinPageUrl(done.subdomain)} className="break-all text-xl font-bold underline underline-offset-4">
          {done.subdomain}.solborn.xyz
        </a>
        {done.pictureRefused && (
          <p className="m-0 text-sm leading-snug text-[#3A3A3A]">
            We left the picture off: it didn&apos;t pass our content check (nudity, gore or hate symbols).
          </p>
        )}
        <p className="m-0 text-base leading-normal text-[#3A3A3A]">
          The house shows up in the village within a minute. Feeding the pet is your job: sign in with the same wallet on
          the pet page.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/pet" className={solidButton}>
            Feed the pet
          </Link>
          <Link href="/village" className={outlineButton}>
            See the village
          </Link>
          {done.kit && (
            <Link href={`/kit/${done.kit.id}`} className={outlineButton}>
              Edit the page
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
