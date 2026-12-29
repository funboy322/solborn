/**
 * Who may claim a page address: a caller holding the wallet's signature for
 * that address. The launch form claims and deploys with one 'sync' signature,
 * which proves the same thing as a 'claim' one, so either is accepted.
 * Server only (node:crypto).
 */

import { verifySubdomainAuth, type SubdomainAuthError } from '@/lib/subdomain-auth-server'
import type { SubdomainAuth } from '@/lib/subdomain-auth'

export function claimAuthError(
  subdomain: string,
  wallet: string,
  auth: SubdomainAuth | undefined,
): SubdomainAuthError | null {
  const asClaim = verifySubdomainAuth('claim', subdomain, wallet, auth)
  return asClaim === 'auth-invalid' ? verifySubdomainAuth('sync', subdomain, wallet, auth) : asClaim
}
