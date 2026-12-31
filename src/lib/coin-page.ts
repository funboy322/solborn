/** Which SolBorn page belongs to a coin. Server only. */

import { HOUSE_SLUG } from '@/lib/house-coin'
import { getProductMirrorsBatch, getSubdomainOwnersBatch, getWalletSlugs } from '@/lib/redis'
import { SBORN_TOKEN_ADDRESS } from '@/lib/sborn'

/**
 * The page this coin already has. A launch from SolBorn is signed by the
 * creator's wallet, so looking through that wallet's pages finds those too.
 */
export async function pageOf(mint: string, creator: string): Promise<string | null> {
  if (mint === SBORN_TOKEN_ADDRESS) return HOUSE_SLUG
  const slugs = await getWalletSlugs(creator)
  const [mirrors, owners] = await Promise.all([getProductMirrorsBatch(slugs), getSubdomainOwnersBatch(slugs)])
  const i = mirrors.findIndex((m, n) => owners[n] === creator && m?.project?.memecoinBrief?.contractAddress === mint)
  return i >= 0 ? slugs[i] : null
}
