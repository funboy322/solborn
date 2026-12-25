'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { isHolidays } from '@/lib/holidays'

const noop = () => () => {}

/** A quiet holiday line for the top banner. Read on the client, so cached pages still switch it off after Jan 6. */
export function HolidayNote() {
  const on = useSyncExternalStore(noop, () => isHolidays(Date.now()), () => false)
  if (!on) return null
  return (
    <>
      {' '}
      <Link href="/village" className="font-bold">
        Happy holidays: it’s snowing in the village.
      </Link>
    </>
  )
}
