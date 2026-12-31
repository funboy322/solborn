/** Reads token lock accounts: Jupiter Lock escrows and Streamflow streams. Apart from check.ts so the browser doesn't load web3.js for it. */

import { PublicKey } from '@solana/web3.js'
import type { RawLock } from '@/lib/check'

/** Where each program keeps the coin's address in its accounts. */
export const JUPITER_MINT_AT = 40
export const STREAMFLOW_MINT_AT = 177

const key = (b: Uint8Array, o: number) => new PublicKey(b.subarray(o, o + 32)).toBase58()
const u64 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(o, true)

/** A Jupiter Lock escrow account. Null when it is cancelled, empty or not one. */
export function jupiterLock(b: Uint8Array): RawLock | null {
  if (b.length < 208) return null
  const [cliff, every, first, per, times, claimed, cancelled] = [144, 152, 160, 168, 176, 184, 200].map((o) => u64(b, o))
  const left = first + per * times - claimed
  if (cancelled > BigInt(0) || left <= BigInt(0)) return null
  return { by: 'Jupiter Lock', maker: key(b, 72), until: Number(cliff + every * times) * 1000, left, vault: null }
}

/** A Streamflow stream account. The amount left is in its vault. */
export function streamflowLock(b: Uint8Array): RawLock | null {
  if (b.length < 241 || u64(b, 25) > BigInt(0)) return null
  return { by: 'Streamflow', maker: key(b, 49), until: Number(u64(b, 33)) * 1000, left: null, vault: key(b, 209) }
}
