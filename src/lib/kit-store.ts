'use client'

/**
 * Kits saved in this browser (localStorage key "solborn-kits").
 * Drafts stay here; claimed kits also have a public mirror in Redis and can
 * be reopened on another device through /api/kits/by-wallet.
 */

import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Kit } from './kit'

type ContentPatch = Partial<Pick<Kit, 'brief' | 'landing' | 'thread' | 'imageId'>>
type StatePatch = Partial<
  Pick<Kit, 'subdomain' | 'ownerWallet' | 'syncedAt' | 'contractAddress' | 'pumpFunUrl' | 'deployedAt'>
>

interface KitStore {
  kits: Record<string, Kit>
  saveKit: (kit: Kit) => void
  /** Creator edits. Bumps updatedAt so the editor can offer a Republish. */
  editKit: (id: string, patch: ContentPatch) => void
  /** Publish bookkeeping (claim, sync, deploy). Not an edit. */
  setKitState: (id: string, patch: StatePatch) => void
}

export const useKitStore = create<KitStore>()(
  persist(
    (set) => ({
      kits: {},
      saveKit: (kit) => set((s) => ({ kits: { ...s.kits, [kit.id]: kit } })),
      editKit: (id, patch) =>
        set((s) => {
          const kit = s.kits[id]
          if (!kit) return s
          return { kits: { ...s.kits, [id]: { ...kit, ...patch, updatedAt: Date.now() } } }
        }),
      setKitState: (id, patch) =>
        set((s) => {
          const kit = s.kits[id]
          if (!kit) return s
          return { kits: { ...s.kits, [id]: { ...kit, ...patch } } }
        }),
    }),
    { name: 'solborn-kits', version: 1 },
  ),
)

const subscribeHydration = (onChange: () => void) => useKitStore.persist.onFinishHydration(onChange)
const hydratedSnapshot = () => useKitStore.persist.hasHydrated()
const serverSnapshot = () => false

/** False during server render and until localStorage has been read. */
export function useKitsHydrated(): boolean {
  return useSyncExternalStore(subscribeHydration, hydratedSnapshot, serverSnapshot)
}
