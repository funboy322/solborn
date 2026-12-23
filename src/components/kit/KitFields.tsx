'use client'

import { useState } from 'react'
import { kitErrorMessage, regenerateLanding } from '@/lib/kit-api'
import { useKitStore } from '@/lib/kit-store'
import type { Kit } from '@/lib/kit'
import type { KitBrief } from '@/lib/ai/kit-prompt'
import type { LandingContent } from '@/lib/types'
import { TextArea, TextField } from './Field'
import { Section } from './Section'
import { outlineButton } from './styles'

export function KitFields({ kit }: { kit: Kit }) {
  const editKit = useKitStore((s) => s.editKit)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = Boolean(kit.contractAddress)
  const lore = kit.landing.lore ?? []

  const setBrief = (patch: Partial<KitBrief>) => editKit(kit.id, { brief: { ...kit.brief, ...patch } })
  const setLanding = (patch: Partial<LandingContent>) =>
    editKit(kit.id, { landing: { ...kit.landing, ...patch } })

  async function regenerate() {
    setBusy(true)
    setError(null)
    const res = await regenerateLanding(kit.brief)
    setBusy(false)
    if (!res.ok) {
      setError(kitErrorMessage(res.error, res.retryInMs))
      return
    }
    editKit(kit.id, { landing: res.value.landing })
  }

  return (
    <>
      <Section
        title="(Name & ticker)"
        note={live ? 'Locked: the name and ticker are on-chain now.' : 'The ticker is 2 to 10 letters or digits.'}
      >
        <TextField label="Name" value={kit.brief.name} maxLength={32} disabled={live} onChange={(v) => setBrief({ name: v })} />
        <TextField
          label="Ticker"
          value={kit.brief.ticker}
          maxLength={10}
          disabled={live}
          onChange={(v) => setBrief({ ticker: v.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
        />
        <TextField label="Tagline" value={kit.brief.tagline} maxLength={80} onChange={(v) => setBrief({ tagline: v })} />
        <TextArea
          label="The story in one breath (used when you regenerate)"
          value={kit.brief.lore}
          maxLength={400}
          onChange={(v) => setBrief({ lore: v })}
        />
      </Section>

      <Section
        title="(Landing page)"
        error={error}
        action={
          <button type="button" className={outlineButton} disabled={busy} onClick={() => void regenerate()}>
            {busy ? 'Writing…' : 'Regenerate'}
          </button>
        }
      >
        <TextField
          label="Headline"
          value={kit.landing.hero.headline}
          maxLength={120}
          onChange={(v) => setLanding({ hero: { ...kit.landing.hero, headline: v } })}
        />
        <TextArea
          label="Subhead"
          value={kit.landing.hero.subhead}
          maxLength={240}
          onChange={(v) => setLanding({ hero: { ...kit.landing.hero, subhead: v } })}
        />
        {lore.map((paragraph, i) => (
          <TextArea
            key={`lore-${i}`}
            label={`Lore, paragraph ${i + 1}`}
            value={paragraph}
            maxLength={600}
            rows={4}
            onChange={(v) => setLanding({ lore: lore.map((p, j) => (j === i ? v : p)) })}
          />
        ))}
        {kit.landing.faq.map((item, i) => (
          <div key={`faq-${i}`} className="flex flex-col gap-3">
            <TextField
              label={`Question ${i + 1}`}
              value={item.question}
              maxLength={120}
              onChange={(v) =>
                setLanding({ faq: kit.landing.faq.map((f, j) => (j === i ? { ...f, question: v } : f)) })
              }
            />
            <TextArea
              label={`Answer ${i + 1}`}
              value={item.answer}
              maxLength={400}
              onChange={(v) =>
                setLanding({ faq: kit.landing.faq.map((f, j) => (j === i ? { ...f, answer: v } : f)) })
              }
            />
          </div>
        ))}
      </Section>
    </>
  )
}
