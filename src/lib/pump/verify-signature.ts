import { ed25519 } from '@noble/curves/ed25519'
import type { VersionedTransaction } from '@solana/web3.js'

/**
 * True when `signer` is a required signer of the transaction and its
 * signature verifies against the message as it is now. Catches a wallet that
 * dropped the signature or changed the message after it was made.
 */
export function hasValidSignature(tx: VersionedTransaction, signer: string): boolean {
  const { numRequiredSignatures } = tx.message.header
  const index = tx.message.staticAccountKeys
    .slice(0, numRequiredSignatures)
    .findIndex((k) => k.toBase58() === signer)
  if (index < 0) return false
  const sig = tx.signatures[index]
  if (!sig) return false
  try {
    return ed25519.verify(sig, tx.message.serialize(), tx.message.staticAccountKeys[index].toBytes())
  } catch {
    return false
  }
}
