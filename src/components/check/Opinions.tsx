'use client'

/** What holders say about the coin. Each line carries what its wallet holds, so words can be weighed. */

import { useEffect, useState } from 'react'
import { ConnectWallet } from '@/components/kit/ConnectWallet'
import { outlineButton, solidButton } from '@/components/kit/styles'
import { NOTE_MAX, ago } from '@/lib/check'
import { checkErrorMessage, loadOpinions, sayOpinion } from '@/lib/check-api'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { holdLine, shortWallet, type Opinion } from '@/lib/opinions'

export function Opinions({ mint }: { mint: string }) {
  const signer = useSolanaSigner({ chain: 'solana:mainnet' })
  const [list, setList] = useState<{ rows: Opinion[]; now: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)

  useEffect(() => {
    let live = true
    void loadOpinions(mint).then((r) => {
      if (!live) return
      if (r.ok) setList({ rows: r.value.opinions, now: Date.now() })
      else setFailed(true)
    })
    return () => {
      live = false
    }
  }, [mint])

  const me = signer.walletAddress ? shortWallet(signer.walletAddress) : null
  const mine = list?.rows.find((o) => o.by === me)

  async function send(words: string | null) {
    setBusy(true)
    setMessage(null)
    const res = await sayOpinion(signer, mint, words)
    setBusy(false)
    if (!res.ok) return setMessage({ bad: true, text: checkErrorMessage(res.error) })
    setFailed(false)
    setList({ rows: res.value.opinions, now: Date.now() })
    setText('')
    setMessage({ bad: false, text: words === null ? 'Removed.' : 'It’s on the page.' })
  }

  return (
    <>
      {failed && <p className="m-0 text-lg">Couldn’t load what holders wrote. Reload the page to try again.</p>}
      {!failed && list === null && <p className="m-0 text-lg text-muted">Loading…</p>}
      {list?.rows.length === 0 && <p className="m-0 text-lg">No holder has written here yet.</p>}
      {list && list.rows.length > 0 && (
        <ul className="m-0 flex max-w-[820px] list-none flex-col p-0">
          {list.rows.map((o) => (
            <li key={`${o.by}${o.at}`} className="border-b border-line py-4">
              <p className="m-0 text-lg leading-snug [overflow-wrap:anywhere]">{o.text}</p>
              <p className="m-0 mt-1.5 text-sm leading-snug text-muted">
                <span className="font-bold text-ink">{o.by}</span> {holdLine(o, list.now)}. Written {ago(o.at, list.now)}.
              </p>
            </li>
          ))}
        </ul>
      )}

      {!open ? (
        <button type="button" className={`mt-6 ${outlineButton}`} onClick={() => setOpen(true)}>
          I hold this coin
        </button>
      ) : (
        <div className="mt-8 flex max-w-[640px] flex-col items-start gap-4">
          <ConnectWallet />
          <label htmlFor="opinion" className="text-sm font-medium text-muted">
            {mine ? 'Change what you wrote' : 'What do you think of this coin?'}
          </label>
          <textarea
            id="opinion"
            rows={2}
            value={text}
            maxLength={NOTE_MAX}
            onChange={(e) => setText(e.target.value)}
            className="w-full resize-none border-0 border-b-[1.5px] border-ink bg-transparent text-lg leading-snug"
          />
          <div className="flex flex-wrap gap-3">
            <button type="button" className={solidButton} disabled={!me || busy || text.trim().length < 3} onClick={() => void send(text)}>
              {busy ? 'Sign in your wallet…' : 'Sign and post'}
            </button>
            {mine && (
              <button type="button" className={outlineButton} disabled={busy} onClick={() => void send(null)}>
                Remove mine
              </button>
            )}
          </div>
          <p role="status" className={`m-0 min-h-5 text-sm leading-snug ${message?.bad ? 'font-bold text-danger' : 'text-muted'}`}>
            {message?.text ??
              'Your wallet signs a text message, which can’t move SOL or tokens. The page will show a short form of your address and how much you hold.'}
          </p>
        </div>
      )}
    </>
  )
}
