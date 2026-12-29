/** Browser calls for /bring, and the sentences shown for their errors. */

import type { BringPreview } from '@/lib/bring'
import { getJson, kitErrorMessage, postJson, type ApiResult } from '@/lib/kit-api'
import type { ProductMirror } from '@/lib/redis'
import { signSubdomainAuth, type SubdomainAuth } from '@/lib/subdomain-auth'

export const lookUpCoin = (mint: string) => getJson<BringPreview>(`/api/bring?mint=${encodeURIComponent(mint)}`)

export interface Brought {
  subdomain: string
  mirror: ProductMirror
  /** The picture failed the content check, so the page has none. */
  pictureRefused: boolean
}

/** One wallet signature, then the page is written. */
export async function bringCoin(
  signer: Parameters<typeof signSubdomainAuth>[0],
  input: { mint: string; subdomain: string; tagline: string; withoutPicture: boolean },
): Promise<ApiResult<Brought>> {
  if (!signer.walletAddress || !signer.signMessage) return { ok: false, error: 'wallet-cannot-sign' }
  let auth: SubdomainAuth
  try {
    auth = await signSubdomainAuth(signer, 'claim', input.subdomain)
  } catch {
    return { ok: false, error: 'signature-declined' }
  }
  return postJson<Brought>('/api/bring', { ...input, ownerWallet: signer.walletAddress, auth })
}

const MESSAGES: Record<string, string> = {
  'mint-invalid': 'That isn’t a contract address or a pump.fun link. Copy the address from the coin’s page and paste it here.',
  'not-pump': 'There is no pump.fun coin at that address. Coins from other launchpads can’t move in yet.',
  'coin-nameless': 'Solana has no name for this coin yet. If you just launched it, try again in a minute.',
  'not-creator': 'This wallet didn’t create the coin. Connect the one pump.fun lists as its creator.',
  'already-here': 'This coin already has a page here. Search for it again to open it.',
  'picture-failed': 'We couldn’t copy the picture from pump.fun. Nothing was saved. Try again, or go on without it.',
}

export function bringErrorMessage(error: string): string {
  return MESSAGES[error] ?? kitErrorMessage(error)
}
