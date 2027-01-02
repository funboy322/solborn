'use client'

/**
 * One coin's report: is the dev here, what the creator wallet did, and the
 * notes it signed. Facts only. Anything that couldn't be read says so instead
 * of looking clean.
 */

import { useEffect, useState } from 'react'
import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { accentButton, outlineButton, solidButton } from '@/components/kit/styles'
import {
  NOTE_MAX,
  STATE_TITLE,
  ago,
  checkPost,
  dayText,
  devState,
  lockLine,
  pctText,
  stateLine,
  type CheckView,
  type DevMove,
  type DevMoves,
  type DevState,
  type Market,
} from '@/lib/check'
import { checkErrorMessage, checkIn, loadMarket, lookUp } from '@/lib/check-api'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { coinPageUrl } from '@/lib/kit'
import { HOUSE_SLUG } from '@/lib/house-coin'
import { petStage, petVariant } from '@/lib/pet/state'
import type { PetMood } from '@/lib/pet/sprite'
import { shortWallet as short } from '@/lib/opinions'
import { CheckMap } from './CheckMap'
import { Opinions } from './Opinions'
import { SITE_CHECK_URL } from './url'

const label = 'text-sm font-medium text-muted'
const MOOD: Record<DevState, PetMood> = { here: 'happy', quiet: 'calm', silent: 'asleep', unknown: 'calm' }

export function CheckCoin({ mint }: { mint: string }) {
  const [view, setView] = useState<CheckView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(0)

  useEffect(() => {
    let live = true
    void lookUp(mint).then((r) => {
      if (!live) return
      setNow(Date.now())
      if (r.ok) setView(r.value)
      else setError(r.error)
    })
    return () => {
      live = false
    }
  }, [mint])

  if (error) {
    return (
      <p role="alert" className="mt-14 max-w-[640px] text-lg font-bold">
        {checkErrorMessage(error)}
      </p>
    )
  }
  if (!view) {
    return (
      <p role="status" className="mt-14 text-lg text-muted">
        Reading Solana…
      </p>
    )
  }

  const state = devState(view, now)
  const post = `https://x.com/intent/post?text=${encodeURIComponent(checkPost(view, now))}&url=${encodeURIComponent(SITE_CHECK_URL + mint)}`

  return (
    <div className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-7">
        <div className="min-w-0 flex-[1_1_480px]">
          <p className="m-0 text-lg [overflow-wrap:anywhere]">
            <span className="font-bold">{`$${view.ticker}`}</span> <span className="text-muted">{view.name}</span>
          </p>
          <h1 className="mt-2 text-[clamp(40px,6.2vw,92px)] font-black uppercase leading-[0.9] tracking-[-0.05em]">{STATE_TITLE[state]}</h1>
          <p className="mt-4 max-w-[640px] text-lg leading-snug text-soft">{stateLine(view, now)}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <a href={post} target="_blank" rel="noopener noreferrer" className={`${accentButton} no-underline`}>
            Post on X
          </a>
          <a href={`https://pump.fun/coin/${mint}`} target="_blank" rel="noopener noreferrer" className={`${outlineButton} no-underline`}>
            Open on pump.fun
          </a>
          {view.page && (
            <a href={coinPageUrl(view.page)} className={`${outlineButton} no-underline`}>
              See its pet
            </a>
          )}
        </div>
      </div>

      {view.dev && <DevFigures view={view} now={now} />}

      <section className={view.dev ? 'mt-10' : 'mt-12 border-t-[1.5px] border-ink pt-8'}>
        <h2 className={`mb-5 ${label}`}>(Who holds it)</h2>
        <CheckMap
          mint={mint}
          devLockPct={view.locks?.dev.pct ?? 0}
          pet={{ stage: petStage(true, view.stats), mood: MOOD[state], variant: petVariant(view.page ?? mint) }}
        />
      </section>

      {view.moves && view.moves.list.length > 0 && (
        <Section title="(What the dev did with the coin)">
          <Moves moves={view.moves} now={now} />
        </Section>
      )}

      <Section title="(More from the chain)">
        <Facts view={view} now={now} />
      </Section>

      <Section title="(Dev’s notes)">
        {view.notes.length === 0 ? (
          <p className="m-0 text-lg">The dev hasn’t left a note here yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {view.notes.map((n) => (
              <li key={n.at} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-4">
                <span className="min-w-0 flex-[1_1_320px] text-lg leading-snug [overflow-wrap:anywhere]">{n.note}</span>
                <span className="text-sm text-muted">{ago(n.at, now)}</span>
              </li>
            ))}
          </ul>
        )}
        <CheckInForm
          view={view}
          onDone={(v) => {
            setNow(Date.now())
            setView(v)
          }}
        />
      </Section>

      <Section title="(What holders say)">
        <Opinions mint={mint} />
      </Section>

      <Section title="(What this can’t see)">
        <p className="m-0 max-w-[720px] text-lg leading-snug">
          We only look at the wallet pump.fun names as the creator, and at the 20 biggest accounts. A dev can hold or sell from
          another one. A tie means coins or the first SOL went from one wallet to another. It doesn’t prove they belong to one
          person, and no tie doesn’t prove they don’t. A check-in proves the wallet is in use, not that the coin is good.
        </p>
        {view.page === HOUSE_SLUG && <p className="m-0 mt-4 max-w-[720px] text-lg leading-snug">$SBORN is our own coin. It gets the same check as every other one.</p>}
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pt-8">
      <h2 className={`flex-[1_1_200px] ${label}`}>{title}</h2>
      <div className="min-w-0 flex-[999_1_560px]">{children}</div>
    </section>
  )
}

const UNREAD = 'Couldn’t read it just now'

function marketText(m: Market | 'none' | 'failed' | null): string {
  if (m === null) return 'Asking DexScreener…'
  if (m === 'failed') return UNREAD
  if (m === 'none') return 'Not listed on DexScreener'
  const n = (x: number) => Math.round(x).toLocaleString('en-US')
  return `${n(m.buys24h + m.sells24h)} (${n(m.buys24h)} buys, ${n(m.sells24h)} sells), $${n(m.volume24h)}, says DexScreener`
}

interface Figure {
  name: string
  big: string
  text: string
}

/** What the creator wallet holds, sold and locked. A read that failed shows a question mark, never a zero. */
function devFigures({ heldPct, moves, locks }: CheckView, now: number): Figure[] {
  const sold = { name: 'Sold' }
  const held = { name: 'Holds now' }
  const locked = { name: 'Locked' }
  const looked = moves && (moves.more ? `in its last ${moves.read} moves with the coin` : 'since it first held the coin')
  return [
    heldPct === null ? { ...held, big: '?', text: UNREAD } : { ...held, big: pctText(heldPct), text: 'of supply, in the creator wallet' },
    !moves || (moves.read === 0 && moves.more)
      ? { ...sold, big: '?', text: UNREAD }
      : moves.read === 0
        ? { ...sold, big: '0%', text: 'No moves found in its usual token account' }
        : moves.sales === 0
          ? { ...sold, big: '0%', text: `No sales for SOL or USDC ${looked}` }
          : {
              ...sold,
              big: pctText(moves.soldPct),
              text: `in ${moves.sales} ${moves.sales === 1 ? 'sale' : 'sales'} ${looked}. The latest was ${ago(moves.lastSaleAt!, now)}`,
            },
    !locks
      ? { ...locked, big: '?', text: UNREAD }
      : locks.dev.count
        ? { ...locked, big: pctText(locks.dev.pct), text: lockLine(locks.dev).replace(/^\S+ of supply /, '') }
        : { ...locked, big: '0%', text: 'Nothing found in Jupiter Lock or Streamflow' },
  ]
}

function DevFigures({ view, now }: { view: CheckView; now: number }) {
  return (
    <dl className="m-0 mt-10 grid border-y-[1.5px] border-ink sm:grid-cols-3">
      {devFigures(view, now).map((f) => (
        <div key={f.name} className="border-line py-5 max-sm:border-t max-sm:first:border-t-0 sm:border-l sm:px-6 sm:first:border-l-0 sm:first:pl-0">
          <dt className="text-base text-muted">{f.name}</dt>
          <dd className="m-0">
            <span className="block text-[clamp(40px,5vw,68px)] font-black leading-none tracking-[-0.04em]">{f.big}</span>
            <span className="mt-2 block text-base leading-snug text-soft">{f.text}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

const DID: Record<DevMove['what'], string> = {
  bought: 'Bought',
  got: 'Received',
  sold: 'Sold',
  sent: 'Sent out',
  locked: 'Locked',
  unlocked: 'Unlocked',
}

function Moves({ moves, now }: { moves: DevMoves; now: number }) {
  return (
    <ol className="m-0 flex max-w-[820px] list-none flex-col p-0">
      {moves.list.map((m, i) => (
        <li key={m.signature ?? i} className="flex flex-wrap items-baseline gap-x-8 gap-y-1 border-b border-line py-3.5 text-lg leading-snug">
          <span className="flex-[1_0_100%] text-muted sm:flex-[0_0_190px]">{now - m.at < 30 * 86_400_000 ? ago(m.at, now) : dayText(m.at)}</span>
          <span className="min-w-0 flex-1">
            <b>{DID[m.what]}</b> {pctText(m.pct)} of supply
          </span>
          {m.signature && (
            <a href={`https://solscan.io/tx/${m.signature}`} target="_blank" rel="noopener noreferrer" className="text-base underline underline-offset-4">
              See it<span className="sr-only"> on Solscan</span>
            </a>
          )}
        </li>
      ))}
    </ol>
  )
}

function Facts({ view, now }: { view: CheckView; now: number }) {
  const { moves, locks, stats } = view
  const [market, setMarket] = useState<Market | 'none' | 'failed' | null>(null)
  useEffect(() => {
    let live = true
    void loadMarket(view.mint).then((m) => live && setMarket(m))
    return () => {
      live = false
    }
  }, [view.mint])
  const sent: [string, string][] = moves && moves.sentPct > 0 ? [['Sent out', `${pctText(moves.sentPct)} of supply, to other wallets or programs`]] : []

  const rows: [string, React.ReactNode][] = [
    [
      'Creator wallet',
      view.dev ? (
        <>
          <a href={`https://solscan.io/account/${view.dev}`} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-4">
            {short(view.dev)}
          </a>
          {view.shared && <span className="text-muted">, which set up shared creator fees</span>}
        </>
      ) : (
        'None on record, or a program instead of a wallet'
      ),
    ],
    ...sent,
    ...(locks?.others.count ? ([['Locked by others', lockLine(locks.others)]] as [string, string][]) : []),
    ['Coin last moved', view.coinLastAt === null ? UNREAD : ago(view.coinLastAt, now)],
    ['Trades in 24 hours', marketText(market)],
    ['Curve', stats.graduated ? 'Filled, trading on PumpSwap' : `${Math.floor(stats.progressPct)}% sold`],
  ]
  return (
    <>
      <dl className="m-0 flex max-w-[820px] flex-col">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-baseline gap-x-8 gap-y-1 border-b border-line py-3.5 text-lg leading-snug">
            <dt className="flex-[0_0_190px] text-muted">{k}</dt>
            <dd className="m-0 min-w-0 flex-[1_1_300px]">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 mt-4 text-sm text-muted">Read from Solana {ago(view.readAt, now)}.</p>
    </>
  )
}

function CheckInForm({ view, onDone }: { view: CheckView; onDone: (v: CheckView) => void }) {
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)

  if (!view.dev) return null
  const right = signer.walletAddress === view.dev

  async function send() {
    setBusy(true)
    setMessage(null)
    const res = await checkIn(signer, view.mint, note)
    setBusy(false)
    if (!res.ok) return setMessage({ bad: true, text: checkErrorMessage(res.error) })
    setNote('')
    setMessage({ bad: false, text: 'You’re checked in for a week.' })
    onDone(res.value)
  }

  if (!open) {
    return (
      <button type="button" className={`mt-6 ${outlineButton}`} onClick={() => setOpen(true)}>
        I’m the dev
      </button>
    )
  }
  return (
    <div className="mt-8 flex max-w-[640px] flex-col items-start gap-4">
      <ConnectWallet />
      {!right && (
        <p className="m-0 text-base leading-snug text-soft">
          {signer.walletAddress ? 'This wallet didn’t create the coin. ' : ''}Connect the wallet that created it: {short(view.dev)}.
        </p>
      )}
      <label htmlFor="note" className={label}>
        What did you do for the coin this week?
      </label>
      <textarea
        id="note"
        rows={2}
        value={note}
        maxLength={NOTE_MAX}
        onChange={(e) => setNote(e.target.value)}
        className="w-full resize-none border-0 border-b-[1.5px] border-ink bg-transparent text-lg leading-snug"
      />
      <button type="button" className={solidButton} disabled={!right || busy || note.trim().length < 3} onClick={() => void send()}>
        {busy ? 'Sign in your wallet…' : 'Sign and check in'}
      </button>
      <p role="status" className={`m-0 min-h-5 text-sm ${message?.bad ? 'font-bold text-danger' : 'text-muted'}`}>
        {message?.text ?? 'Your wallet shows a text message. It can’t move SOL or tokens.'}
      </p>
    </div>
  )
}
