/**
 * Wallet-signed authorisation for /api/subdomain/{claim,sync}.
 *
 * The client signs a short text message with the owner wallet; the server
 * rebuilds the same text from the request fields and verifies the ed25519
 * signature against the owner's public key. Without this, anyone who knew
 * a wallet address (it is public on-chain) could overwrite that owner's page.
 *
 * This file is client-safe. Server verification lives in
 * subdomain-auth-server.ts (uses node:crypto).
 */

export type SubdomainAuthAction = 'claim' | 'sync'

/** How long a signed message stays valid, in ms. */
export const SUBDOMAIN_AUTH_TTL_MS = 5 * 60 * 1000

export interface SubdomainAuth {
  /** ms timestamp embedded in the signed message. */
  issuedAt: number
  /** base64 ed25519 signature over the message bytes. */
  signature: string
}

export function buildSubdomainAuthMessage(
  action: SubdomainAuthAction,
  subdomain: string,
  ownerWallet: string,
  issuedAt: number,
): string {
  return [
    'SolBorn: authorise subdomain change',
    `Action: ${action}`,
    `Subdomain: ${subdomain}`,
    `Wallet: ${ownerWallet}`,
    `Issued: ${issuedAt}`,
  ].join('\n')
}

/** Asks the connected wallet to sign the auth message. Throws if it cannot. */
export async function signSubdomainAuth(
  signer: {
    walletAddress: string | null
    signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null
  },
  action: SubdomainAuthAction,
  subdomain: string,
): Promise<SubdomainAuth> {
  if (!signer.walletAddress || !signer.signMessage) {
    throw new Error('This wallet cannot sign messages.')
  }
  const issuedAt = Date.now()
  const text = buildSubdomainAuthMessage(action, subdomain, signer.walletAddress, issuedAt)
  const sig = await signer.signMessage(new TextEncoder().encode(text))
  let bin = ''
  for (const b of sig) bin += String.fromCharCode(b)
  return { issuedAt, signature: btoa(bin) }
}
