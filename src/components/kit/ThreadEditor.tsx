'use client'

import { useState } from 'react'
import { kitErrorMessage, regenerateThread } from '@/lib/kit-api'
import { useKitStore } from '@/lib/kit-store'
import { threadAsText, type Kit } from '@/lib/kit'
import { CopyButton } from './CopyButton'
import { TextArea } from './Field'
import { Section } from './Section'
import { outlineButton } from './styles'

export function ThreadEditor({ kit }: { kit: Kit }) {
  const editKit = useKitStore((s) => s.editKit)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tweets = kit.thread.tweets

  async function regenerate() {
    setBusy(true)
    setError(null)
    const res = await regenerateThread(kit.brief)
    setBusy(false)
    if (!res.ok) {
      setError(kitErrorMessage(res.error, res.retryInMs))
      return
    }
    editKit(kit.id, { thread: res.value.thread })
  }

  return (
    <Section
      title="(Launch thread)"
      note="Posts for X. Each one has to fit in 280 characters."
      error={error}
      action={
        <div className="flex flex-wrap gap-2">
          {tweets.length > 0 && <CopyButton text={threadAsText(kit.thread)} label="Copy all" className={outlineButton} />}
          <button type="button" className={outlineButton} disabled={busy} onClick={() => void regenerate()}>
            {busy ? 'Writing…' : tweets.length ? 'Regenerate' : 'Write it'}
          </button>
        </div>
      }
    >
      {tweets.map((tweet, i) => (
        <TextArea
          key={`tweet-${i}`}
          label={`Post ${i + 1}`}
          value={tweet}
          maxLength={280}
          showCount
          onChange={(v) =>
            editKit(kit.id, { thread: { ...kit.thread, tweets: tweets.map((t, j) => (j === i ? v : t)) } })
          }
        />
      ))}
    </Section>
  )
}
