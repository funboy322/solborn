/** Browser side of the launch funnel: one count per step per browser per day. Sends the step name only. */

import type { BrowserStep } from '@/lib/funnel-steps'

export function countOnce(step: BrowserStep) {
  try {
    const key = `sb-${step}`
    const today = new Date().toISOString().slice(0, 10)
    if (localStorage.getItem(key) === today) return
    localStorage.setItem(key, today)
    void fetch('/api/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Private mode without storage: skip counting.
  }
}
