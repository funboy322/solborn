'use client'

/**
 * "Your kits": drafts in this browser, plus kits the connected wallet
 * claimed on another device (opening one copies it into this browser).
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSolanaSigner } from '@/lib/hooks/useSolanaSigner'
import { listWalletKits } from '@/lib/kit-api'
import { useKitStore, useKitsHydrated } from '@/lib/kit-store'
import type { Kit } from '@/lib/kit'

function status(kit: Kit) {
  if (kit.contractAddress) return 'Live'
  if (kit.subdomain) return `${kit.subdomain}.solborn.xyz`
  return 'Draft'
}

export function MyKits() {
  const router = useRouter()
  const hydrated = useKitsHydrated()
  const kits = useKitStore((s) => s.kits)
  const saveKit = useKitStore((s) => s.saveKit)
  const wallet = useSolanaSigner().walletAddress
  const [remote, setRemote] = useState<Kit[]>([])

  useEffect(() => {
    if (!wallet) return
    let cancelled = false
    void listWalletKits(wallet).then((res) => {
      if (!cancelled && res.ok) setRemote(res.value)
    })
    return () => {
      cancelled = true
    }
  }, [wallet])

  if (!hydrated) return null

  const local = Object.values(kits).sort((a, b) => b.updatedAt - a.updatedAt)
  const localSlugs = new Set(local.map((k) => k.subdomain).filter(Boolean))
  const fromWallet = wallet
    ? remote.filter((k) => k.ownerWallet === wallet && !kits[k.id] && !localSlugs.has(k.subdomain))
    : []
  const all = [...local, ...fromWallet]
  if (all.length === 0) return null

  return (
    <section id="kits" className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
      <h2 className="mb-6 text-sm font-medium text-[#555555]">(Your kits)</h2>
      <ul className="flex flex-col">
        {all.map((kit) => (
          <li
            key={kit.id}
            className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-[22px]"
          >
            <button
              type="button"
              onClick={() => {
                if (!kits[kit.id]) saveKit(kit)
                router.push(`/kit/${kit.id}`)
              }}
              className="text-left text-[clamp(28px,3.6vw,48px)] font-extrabold tracking-[-0.03em] hover:text-[#555555]"
            >
              {`$${kit.brief.ticker}`}
            </button>
            <span className="text-base text-[#3A3A3A]">
              {kit.brief.name} · {status(kit)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
