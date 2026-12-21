import type { ProductMirror } from '@/lib/redis'

/** Keep on-chain facts from the stored mirror when a sync would drop or change them. */
export function keepDeployedFacts(current: ProductMirror | null, incoming: ProductMirror): ProductMirror {
  const deployed = current?.project.memecoinBrief
  if (!current || !deployed?.contractAddress) return incoming
  return {
    ...incoming,
    project: {
      ...incoming.project,
      name: current.project.name,
      memecoinBrief: {
        ...incoming.project.memecoinBrief,
        ...deployed,
        // Everything but the on-chain facts follows the incoming edit.
        ...(incoming.project.memecoinBrief ?? {}),
        contractAddress: deployed.contractAddress,
        pumpFunUrl: deployed.pumpFunUrl,
        ticker: deployed.ticker,
      },
    },
  }
}
