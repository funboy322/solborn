/**
 * The last deploy transaction prepare-create handed out for a slug, and the
 * decision whether a new one may be built. Pure, so it can be tested.
 */

import { isMintAddress } from '@/lib/mint-address'

export interface PendingDeploy {
  mint: string
  /** Last block height at which the deploy transaction's blockhash is valid. */
  lastValidBlockHeight: number
}

/** Rough Solana block time, used only to tell the client when to retry. */
export const MS_PER_BLOCK = 400
/** A blockhash lives about 150 blocks (~60-90 s); never ask for a longer wait. */
export const MAX_RETRY_MS = 90_000
/**
 * Extra blocks to wait past lastValidBlockHeight. A transaction included in
 * the last valid block can take a few blocks to show at 'confirmed', so the
 * on-chain check could briefly miss it; this margin (~4 s) covers that lag.
 */
export const CONFIRMATION_MARGIN_BLOCKS = 10

/** Read a stored record. Anything malformed counts as no record. */
export function parsePendingDeploy(raw: unknown): PendingDeploy | null {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (typeof raw !== 'object' || raw === null) return null
  const { mint, lastValidBlockHeight } = raw as Record<string, unknown>
  if (!isMintAddress(mint)) return null
  if (typeof lastValidBlockHeight !== 'number' || !Number.isFinite(lastValidBlockHeight)) return null
  return { mint, lastValidBlockHeight }
}

export type PendingDecision =
  /** No earlier deploy can still land: build a new one. */
  | { kind: 'clear' }
  /** The earlier deploy landed: record it, refuse a second one. */
  | { kind: 'landed'; mint: string }
  /** The earlier deploy may still land: refuse until its blockhash expires. */
  | { kind: 'pending'; retryInMs: number }

/**
 * `landed` is whether the pending mint exists on-chain; `currentBlockHeight`
 * is the chain's height now. A transaction can no longer land once the
 * height passes its lastValidBlockHeight, so an old record whose mint never
 * appeared blocks nothing, however long it stays in Redis.
 */
export function decidePendingDeploy(
  pending: PendingDeploy | null,
  landed: boolean,
  currentBlockHeight: number,
): PendingDecision {
  if (!pending) return { kind: 'clear' }
  if (landed) return { kind: 'landed', mint: pending.mint }
  const lastBlockItCouldShow = pending.lastValidBlockHeight + CONFIRMATION_MARGIN_BLOCKS
  if (currentBlockHeight > lastBlockItCouldShow) return { kind: 'clear' }
  const blocksLeft = lastBlockItCouldShow - currentBlockHeight + 1
  return { kind: 'pending', retryInMs: Math.min(MAX_RETRY_MS, blocksLeft * MS_PER_BLOCK) }
}
