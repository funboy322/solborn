'use client'

import { countOnce } from '@/lib/funnel-client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { generateKit, kitErrorMessage } from '@/lib/kit-api'
import { newKitId } from '@/lib/kit'
import { useKitStore } from '@/lib/kit-store'

/** One click writes a real kit from these, so a visitor can see a result without inventing a meme. */
const EXAMPLES = ['a cat that is scared of green candles', 'a grandpa who mines with a shovel', 'a pizza that refuses to be sliced']

export function IdeaForm() {
  const router = useRouter()
  const saveKit = useKitStore((s) => s.saveKit)
  const [idea, setIdea] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // One visit per browser per day for the launch funnel. Only a count is sent.
  useEffect(() => {
    countOnce('visit')
  }, [])

  async function write(line: string) {
    const text = line.trim()
    if (text.length < 3) {
      setError(kitErrorMessage('idea-length'))
      return
    }
    setBusy(true)
    setError(null)
    const res = await generateKit(text)
    if (!res.ok) {
      setBusy(false)
      setError(kitErrorMessage(res.error, res.retryInMs))
      return
    }
    const now = Date.now()
    const id = newKitId()
    saveKit({ id, idea: text, ...res.value, createdAt: now, updatedAt: now })
    router.push(`/kit/${id}`)
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void write(idea)
      }}
      className="flex flex-[1_1_340px] lg:max-w-[420px] flex-col gap-4 bg-[#6B2FD9] p-7 text-white"
    >
      <label htmlFor="idea" className="text-sm font-medium">
        Your joke or meme, in one line
      </label>
      <input
        id="idea"
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        maxLength={280}
        disabled={busy}
        placeholder="a frog that only buys the top"
        className="min-h-[52px] border-0 border-b-[1.5px] border-white bg-transparent px-3.5 text-lg text-white placeholder:text-[#DCCDF8] focus-visible:outline-white"
      />
      <button
        type="submit"
        disabled={busy}
        className="min-h-[52px] bg-[#0A0A0A] text-base font-bold text-white focus-visible:outline-white disabled:opacity-70"
      >
        {busy ? 'Making your coin… about 10 seconds' : error ? 'Try again' : 'Show me my coin'}
      </button>
      <p role="status" aria-live="polite" className={`text-[13px] leading-snug ${error ? 'font-bold text-white' : 'text-[#F1EAFD]'}`}>
        {error ?? 'Free, no wallet needed. Nothing goes on-chain until you launch.'}
      </p>
      {!busy && (
        <div className="flex flex-col items-start gap-1 border-t border-white/40 pt-4 text-sm">
          <span>No idea yet? Try one:</span>
          {EXAMPLES.map((line) => (
            <button
              key={line}
              type="button"
              onClick={() => {
                setIdea(line)
                void write(line)
              }}
              className="min-h-9 text-left font-bold underline underline-offset-4 focus-visible:outline-white pointer-coarse:min-h-11"
            >
              {line}
            </button>
          ))}
        </div>
      )}
    </form>
  )
}
