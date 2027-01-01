'use client'

/** The address bar of /check: takes a contract address or a pump.fun link and opens that coin's page. */

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { mintFromInput } from '@/lib/bring'
import { checkErrorMessage } from '@/lib/check-api'
import { countOnce } from '@/lib/funnel-client'

export function CheckForm({ start = '' }: { start?: string }) {
  const router = useRouter()
  const [address, setAddress] = useState(start)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    countOnce('checkpage')
  }, [])

  function go(e: React.FormEvent) {
    e.preventDefault()
    const mint = mintFromInput(address)
    if (!mint) return setError(checkErrorMessage('mint-invalid'))
    setError(null)
    router.push(`/check/${mint}`)
  }

  return (
    <>
      <form onSubmit={go} className="flex flex-wrap items-end gap-x-6 gap-y-4 bg-accent p-7 text-white">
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
        <button type="submit" className="min-h-[52px] bg-ink px-7 text-base font-bold text-page focus-visible:outline-white max-sm:w-full">
          Check the dev
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-5 max-w-[640px] text-base font-bold text-danger">
          {error}
        </p>
      )}
    </>
  )
}
