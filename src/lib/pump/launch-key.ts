/** What prepare-create keeps in Redis until the wallet has signed. No Solana imports: redis.ts reads it. */

export interface LaunchKey {
  mint: string
  owner: string
  /** The mint's secret key, base64. It controls nothing once the coin exists. */
  secret: string
  /** The transaction we handed out, base64. */
  tx: string
}

export function parseLaunchKey(raw: unknown): LaunchKey | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { mint, owner, secret, tx } = raw as Record<string, unknown>
  return typeof mint === 'string' && typeof owner === 'string' && typeof secret === 'string' && typeof tx === 'string'
    ? { mint, owner, secret, tx }
    : null
}
