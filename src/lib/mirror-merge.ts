import type { ProductMirror } from '@/lib/redis'
import { isImageId } from '@/lib/coin-image'
import { hasMarkup } from '@/lib/markup'
import { isMintAddress, pumpFunCoinUrl } from '@/lib/mint-address'

/** Largest mirror the claim and sync routes accept, as UTF-8 JSON bytes. */
export const MAX_MIRROR_BYTES = 64 * 1024

export function mirrorTooLarge(mirror: unknown): boolean {
  return new TextEncoder().encode(JSON.stringify(mirror) ?? '').length > MAX_MIRROR_BYTES
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Shape check for a client-sent mirror: the ids the routes need, plus the
 * types of the fields that the coin page, Discover and prepare-create read.
 * No HTML anywhere, and no angle brackets in a ticker.
 */
export function isValidMirror(m: unknown): m is ProductMirror {
  if (!isObject(m) || !isObject(m.agent) || !isObject(m.project)) return false
  const { agent, project } = m
  if (!agent.id || !project.id) return false
  for (const text of [project.name, project.tagline, project.description, agent.name]) {
    if (text !== undefined && text !== null && typeof text !== 'string') return false
  }
  if (project.techStack !== undefined && !Array.isArray(project.techStack)) return false
  const brief = project.memecoinBrief
  if (brief !== undefined) {
    if (!isObject(brief)) return false
    if (brief.ticker !== undefined && (typeof brief.ticker !== 'string' || /[<>]/.test(brief.ticker))) return false
    if (brief.imageId !== undefined && !isImageId(brief.imageId)) return false
  }
  return !hasMarkup(agent) && !hasMarkup(project)
}

/** Drop the deploy facts from a client mirror: only the server may set them. */
export function stripDeployFacts(incoming: ProductMirror): ProductMirror {
  const brief = incoming.project?.memecoinBrief
  if (!brief) return incoming
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { contractAddress, pumpFunUrl, brought, ...rest } = brief
  return { ...incoming, project: { ...incoming.project, memecoinBrief: rest } }
}

/** Keep on-chain facts from the stored mirror when a sync would drop or change them. */
export function keepDeployedFacts(current: ProductMirror | null, incoming: ProductMirror): ProductMirror {
  const deployed = current?.project?.memecoinBrief
  if (!current || !deployed?.contractAddress) return incoming
  const project = incoming.project ?? current.project
  const memecoinBrief = {
    ...deployed,
    // Everything but the on-chain facts follows the incoming edit.
    ...(project.memecoinBrief ?? {}),
    contractAddress: deployed.contractAddress,
    pumpFunUrl: deployed.pumpFunUrl,
    ticker: deployed.ticker,
  }
  // pump.fun copied the picture at launch: the page keeps showing that one, or none.
  if (deployed.imageId) memecoinBrief.imageId = deployed.imageId
  else delete memecoinBrief.imageId
  return { ...incoming, project: { ...project, name: current.project.name, memecoinBrief } }
}

/**
 * Merge a client mirror into the stored one. The client never decides the
 * contract address or pump.fun link, with one exception: right after a
 * deploy it may report the mint that prepare-create recorded for this slug
 * (`pendingMint`), and only if `mintExists` confirms it on-chain.
 */
export async function mergeIncomingMirror(
  current: ProductMirror | null,
  incoming: ProductMirror,
  opts: { pendingMint: string | null; mintExists: (mint: string) => Promise<boolean> },
): Promise<ProductMirror> {
  const stripped = keepDeployedFacts(current, stripDeployFacts(incoming))
  if (current?.project?.memecoinBrief?.contractAddress) return stripped

  const claimed = incoming.project?.memecoinBrief?.contractAddress
  const brief = stripped.project?.memecoinBrief
  if (!brief || !isMintAddress(claimed) || claimed !== opts.pendingMint) return stripped
  if (!(await opts.mintExists(claimed))) return stripped

  // The picture pump.fun copied is the one stored when the deploy was prepared,
  // not whatever this sync brings.
  const launched: typeof brief = { ...brief, contractAddress: claimed, pumpFunUrl: pumpFunCoinUrl(claimed) ?? undefined }
  const storedImage = current?.project?.memecoinBrief?.imageId
  if (storedImage) launched.imageId = storedImage
  else delete launched.imageId
  return { ...stripped, project: { ...stripped.project, memecoinBrief: launched } }
}
