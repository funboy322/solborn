/**
 * Who may ask /api/pump/prepare-create for a deploy transaction: only a
 * caller holding the wallet's signature. The deploy modal already asks for a
 * 'sync' signature to republish the page before deploying, so prepare-create
 * accepts that same signature (5 minutes) and the launch needs no extra
 * prompt. The route still checks that the wallet owns the slug.
 * Server only (node:crypto).
 */

import { verifySubdomainAuth, type SubdomainAuthError } from '@/lib/subdomain-auth-server'
import type { SubdomainAuth } from '@/lib/subdomain-auth'

export function prepareAuthError(
  subdomain: string,
  wallet: string,
  auth: SubdomainAuth | undefined,
): SubdomainAuthError | null {
  return verifySubdomainAuth('sync', subdomain, wallet, auth)
}
