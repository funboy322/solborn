'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { generateKit, kitErrorMessage } from '@/lib/kit-api'
import { newKitId } from '@/lib/kit'
import { useKitStore } from '@/lib/kit-store'

export function IdeaForm() {
  const router = useRouter()
  const saveKit = useKitStore((s) => s.saveKit)
  const [idea, setIdea] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // One visit per browser per day for the launch funnel. Only a count is sent.
  useEffect(() => {
    try {
      const today = new Date().toISOString().slice(0, 10)
      if (localStorage.getItem('sb-visit') === today) return
      localStorage.setItem('sb-visit', today)
      void fetch('/api/funnel', { method: 'POST', keepalive: true }).catch(() => {})
    } catch {
      // Private mode without storage: skip counting.
    }
  }, [])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const text = idea.trim()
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
      onSubmit={onSubmit}
      className="flex max-w-[420px] flex-[1_1_340px] flex-col gap-4 bg-[#1F4BFF] p-7 text-white"
    >
      <label htmlFor="idea" className="text-sm font-medium">
        Describe your meme in one line
      </label>
      <input
        id="idea"
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        maxLength={280}
        disabled={busy}
        placeholder="a frog that only buys the top"
        className="min-h-[52px] border-0 border-b-[1.5px] border-white bg-transparent px-3.5 text-lg text-white placeholder:text-[#D6DEFF] focus-visible:outline-white"
      />
      <button
        type="submit"
        disabled={busy}
        className="min-h-[52px] bg-[#0A0A0A] text-base font-bold text-white focus-visible:outline-white disabled:opacity-70"
      >
        {busy ? 'Writing your kit… about 10 seconds' : error ? 'Try again' : 'Generate the kit — free'}
      </button>
      <p role="status" aria-live="polite" className={`text-[13px] leading-snug ${error ? 'font-bold text-white' : 'text-[#EEF2FF]'}`}>
        {error ?? 'You pay only when you deploy.'}
      </p>
    </form>
  )
}
