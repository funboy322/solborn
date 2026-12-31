'use client'

/** Coins whose dev signed in this week. Shows nothing until there is one. */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ago, type RecentCheckin } from '@/lib/check'
import { loadRecent } from '@/lib/check-api'

export function RecentCheckins() {
  const [state, setState] = useState<{ rows: RecentCheckin[]; now: number } | null>(null)
  useEffect(() => {
    let live = true
    void loadRecent().then((r) => live && r.ok && setState({ rows: r.value.recent, now: Date.now() }))
    return () => {
      live = false
    }
  }, [])
  if (!state?.rows.length) return null
  return (
    <section className="mt-16 flex flex-wrap gap-x-16 gap-y-5 border-t-[1.5px] border-ink pt-8">
      <h2 className="flex-[1_1_200px] text-sm font-medium text-muted">(Devs here this week)</h2>
      <ul className="m-0 flex min-w-0 flex-[999_1_560px] list-none flex-col p-0">
        {state.rows.map((r) => (
          <li key={r.mint} className="border-b border-line">
            <Link href={`/check/${r.mint}`} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-4 no-underline hover:text-muted">
              <span className="text-xl font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]">{`$${r.ticker}`}</span>
              <span className="min-w-0 flex-[1_1_260px] [overflow-wrap:anywhere]">{r.note}</span>
              <span className="text-sm text-muted">{ago(r.at, state.now)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
