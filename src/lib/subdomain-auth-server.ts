/**
 * Server-side check for the wallet signature produced by signSubdomainAuth.
 * Node-only: uses node:crypto, no extra dependencies.
 */

import { createPublicKey, verify } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import {
  SUBDOMAIN_AUTH_TTL_MS,
  buildSubdomainAuthMessage,
  type SubdomainAuth,
  type SubdomainAuthAction,
} from './subdomain-auth'

// ASN.1 SubjectPublicKeyInfo header for a raw 32-byte ed25519 key.
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

export type SubdomainAuthError = 'auth-missing' | 'auth-expired' | 'auth-invalid'

export function verifySubdomainAuth(
  action: SubdomainAuthAction,
  subdomain: string,
  ownerWallet: string,
  auth: SubdomainAuth | undefined,
): SubdomainAuthError | null {
  if (
    !auth ||
    typeof auth.signature !== 'string' ||
    typeof auth.issuedAt !== 'number' ||
    !Number.isFinite(auth.issuedAt)
  ) {
    return 'auth-missing'
  }
  // Reject stale messages and ones dated in the future (small clock skew allowed).
  const age = Date.now() - auth.issuedAt
  if (age > SUBDOMAIN_AUTH_TTL_MS || age < -60_000) return 'auth-expired'

  const message = buildSubdomainAuthMessage(action, subdomain, ownerWallet, auth.issuedAt)
  return verifyWalletMessage(ownerWallet, message, auth.signature) ? null : 'auth-invalid'
}

/** True when `signatureB64` is `wallet`'s ed25519 signature over the UTF-8 text. */
export function verifyWalletMessage(wallet: string, text: string, signatureB64: string): boolean {
  try {
    const pubkey = new PublicKey(wallet).toBytes()
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(pubkey)]),
      format: 'der',
      type: 'spki',
    })
    return verify(null, Buffer.from(text, 'utf8'), key, Buffer.from(signatureB64, 'base64'))
  } catch {
    return false
  }
}
