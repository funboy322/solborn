/**
 * The last deploy transaction prepare-create handed out for a slug, and the
 * route's decision whether a new one may be built. Pure (lookups are
 * injected), so it can be tested.
 */

import { isMintAddress } from '@/lib/mint-address'

export interface PendingDeploy {
  mint: string
  /** Last block height at which the deploy transaction's blockhash is valid. */
  lastValidBlockHeight: number
  /** Slug owner when the deploy was prepared. A record for another owner is ignored. */
  owner: string
}

/** Rough Solana block time, used only to tell the client when to retry. */
export const MS_PER_BLOCK = 400
/** A blockhash lives about 150 blocks (~60-90 s); never ask for a longer wait. */
export const MAX_RETRY_MS = 90_000
/** Wait suggested when another prepare for the same slug holds the lock. */
export const LOCK_RETRY_MS = 5_000
/**
 * Extra blocks to wait past lastValidBlockHeight. A transaction included in
 * the last valid block can take a few blocks to show at 'confirmed', so the
 * on-chain check could briefly miss it; this margin (~4 s) covers that lag.
 */
export const CONFIRMATION_MARGIN_BLOCKS = 10

/**
 * Programs that own a pump.fun mint account: SPL Token for the V1
 * create(+buy) path, Token-2022 for createV2. A system-owned account (for
 * example one funded with dust) is not a mint.
 */
export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

/** `accountOwner` is the program owning the account, or null when it does not exist. */
export function isTokenMintOwner(accountOwner: string | null): boolean {
  return accountOwner === TOKEN_PROGRAM_ID || accountOwner === TOKEN_2022_PROGRAM_ID
}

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
  const { mint, lastValidBlockHeight, owner } = raw as Record<string, unknown>
  if (!isMintAddress(mint) || !isMintAddress(owner)) return null
  if (typeof lastValidBlockHeight !== 'number' || !Number.isFinite(lastValidBlockHeight)) return null
  return { mint, lastValidBlockHeight, owner }
}

export type PendingDecision =
  /** No earlier deploy can still land: build a new one. */
  | { kind: 'clear' }
  /** The earlier deploy landed: record it, refuse a second one. */
  | { kind: 'landed'; mint: string }
  /** The earlier deploy may still land: refuse until its blockhash expires. */
  | { kind: 'pending'; retryInMs: number }

/**
 * `landed` is whether the pending mint exists on-chain as a token mint;
 * `currentBlockHeight` is the chain's height now. A transaction can no longer
 * land once the height passes its lastValidBlockHeight, so an old record
 * whose mint never appeared blocks nothing, however long it stays in Redis.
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

export interface PrepareFacts {
  /** Requesting wallet, base58. */
  user: string
  /** Current slug owner from Redis, or null when unclaimed. */
  owner: string | null
  /** contractAddress already on the stored mirror, if any. */
  storedMint: unknown
}

export interface PrepareLookups {
  /** Pending record for the slug (Redis). */
  pending: () => Promise<PendingDeploy | null>
  /** Program owning the account at `address`, or null when it does not exist. */
  accountOwner: (address: string) => Promise<string | null>
  /** Current chain block height. */
  blockHeight: () => Promise<number>
}

export type PrepareDecision =
  | { kind: 'not-owner' }
  /** The stored mirror already has an address. `mint` only when it is valid. */
  | { kind: 'already-deployed'; mint: string | null }
  | { kind: 'landed'; mint: string }
  | { kind: 'pending'; retryInMs: number }
  | { kind: 'build' }

/**
 * prepare-create's order of checks: owner, stored address, then the pending
 * deploy (landed, still able to land, or expired). Lookups run only when
 * needed and their errors propagate, so the route can fail closed.
 */
export async function decidePrepare(facts: PrepareFacts, lookups: PrepareLookups): Promise<PrepareDecision> {
  if (!facts.owner || facts.owner !== facts.user) return { kind: 'not-owner' }
  if (facts.storedMint) {
    return { kind: 'already-deployed', mint: isMintAddress(facts.storedMint) ? facts.storedMint : null }
  }
  const raw = await lookups.pending()
  // A record from a previous owner of the slug says nothing about this one.
  const pending = raw && raw.owner === facts.owner ? raw : null
  if (!pending) return { kind: 'build' }
  const landed = isTokenMintOwner(await lookups.accountOwner(pending.mint))
  const height = landed ? 0 : await lookups.blockHeight()
  const decision = decidePendingDeploy(pending, landed, height)
  return decision.kind === 'clear' ? { kind: 'build' } : decision
}
