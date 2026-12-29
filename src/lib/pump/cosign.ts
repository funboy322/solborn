/**
 * The mint's signature, added after the wallet's.
 *
 * Phantom asks to sign first when a transaction has more than one signer: it
 * can then simulate it properly, and may add its own safety checks to it
 * (docs.phantom.com, "Domain and transaction warnings" and "Transaction
 * validation"). So the mint can't sign in advance; it signs whatever the
 * wallet returns, as long as that is still the launch we built. Pure.
 */

import { ComputeBudgetProgram, Keypair, PublicKey, VersionedTransaction, type VersionedMessage } from '@solana/web3.js'
import type { LaunchKey } from './launch-key'
import { hasValidSignature } from './verify-signature'

/** Runtime checks that wallets add to protect the signer. */
export const LIGHTHOUSE_PROGRAM_ID = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'
/** What a wallet may add around our instructions: safety checks and fee settings. */
const MAY_ADD = new Set([LIGHTHOUSE_PROGRAM_ID, ComputeBudgetProgram.programId.toBase58()])

export type CosignError = 'bad-transaction' | 'wallet-changed-tx' | 'wallet-not-signed'

export function decodeTx(base64: string): VersionedTransaction | null {
  try {
    return VersionedTransaction.deserialize(new Uint8Array(Buffer.from(base64, 'base64')))
  } catch {
    return null
  }
}

/** Each instruction as one comparable string, plus its program. Null when it reads accounts we can't see. */
function instructionsOf(message: VersionedMessage): { program: string; text: string }[] | null {
  if (message.addressTableLookups.length > 0) return null
  const keys = message.staticAccountKeys.map((k: PublicKey) => k.toBase58())
  const out: { program: string; text: string }[] = []
  for (const ix of message.compiledInstructions) {
    const program = keys[ix.programIdIndex]
    const accounts = ix.accountKeyIndexes.map((i) => keys[i])
    if (!program || accounts.some((a) => !a)) return null
    out.push({ program, text: [program, accounts.join(), Buffer.from(ix.data).toString('base64')].join('|') })
  }
  return out
}

const signersOf = (m: VersionedMessage) =>
  m.staticAccountKeys.slice(0, m.header.numRequiredSignatures).map((k: PublicKey) => k.toBase58())

/** True when `got` still does exactly what `sent` did, in order, plus at most what a wallet may add. */
export function isSameLaunch(sent: VersionedMessage, got: VersionedMessage): boolean {
  if (sent.recentBlockhash !== got.recentBlockhash) return false
  const [a, b] = [signersOf(sent), signersOf(got)]
  if (a[0] !== b[0] || a.length !== b.length || a.some((k) => !b.includes(k))) return false
  const ours = instructionsOf(sent)
  const theirs = instructionsOf(got)
  if (!ours || !theirs) return false
  let next = 0
  for (const ix of theirs) {
    if (next < ours.length && ix.text === ours[next].text) next++
    else if (!MAY_ADD.has(ix.program)) return false
  }
  return next === ours.length
}

/** Check what the wallet returned, without signing yet. */
export function checkSigned(key: LaunchKey, signedBase64: string): { tx: VersionedTransaction } | { error: CosignError } {
  const sent = decodeTx(key.tx)
  const got = decodeTx(signedBase64)
  if (!sent || !got) return { error: 'bad-transaction' }
  if (!isSameLaunch(sent.message, got.message)) return { error: 'wallet-changed-tx' }
  if (!hasValidSignature(got, key.owner)) return { error: 'wallet-not-signed' }
  return { tx: got }
}

/** Add the mint's signature to a checked transaction. */
export function addMintSignature(key: LaunchKey, tx: VersionedTransaction): string {
  tx.sign([Keypair.fromSecretKey(new Uint8Array(Buffer.from(key.secret, 'base64')))])
  return Buffer.from(tx.serialize()).toString('base64')
}

/** Why a simulated launch would fail, in our words. */
export function simulationError(err: unknown, logs: readonly string[] | null): 'not-enough-sol' | 'would-fail' {
  const text = `${JSON.stringify(err)} ${(logs ?? []).join(' ')}`
  return /insufficient (lamports|funds)|InsufficientFunds|AccountNotFound/i.test(text) ? 'not-enough-sol' : 'would-fail'
}
