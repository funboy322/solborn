import { Connection, PublicKey } from '@solana/web3.js'
import { isTokenMintOwner } from '@/lib/pump/pending-deploy'

/** Every server RPC request gives up after this long. */
export const RPC_TIMEOUT_MS = 5_000

/**
 * Server-side mainnet connection. The private RPC URL wins over the public
 * one. Each request is aborted after RPC_TIMEOUT_MS: Workers does not enforce
 * maxDuration, and a hung RPC must not outlive the per-slug deploy lock.
 */
export function serverConnection(): Connection {
  const rpcUrl =
    process.env.HELIUS_RPC_URL ??
    process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET ??
    'https://api.mainnet-beta.solana.com'
  return new Connection(rpcUrl, {
    commitment: 'confirmed',
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(RPC_TIMEOUT_MS) }),
  })
}

/** The Helius URL when one is set up: token names come from its DAS methods, which plain RPC nodes lack. */
export function heliusRpcUrl(): string | null {
  const url = process.env.HELIUS_RPC_URL ?? process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET
  return url && /api-key=/.test(url) ? url : null
}

/** Program that owns the account, or null when it does not exist. Throws on RPC errors. */
export async function accountOwner(connection: Connection, address: string): Promise<string | null> {
  const info = await connection.getAccountInfo(new PublicKey(address))
  return info ? info.owner.toBase58() : null
}

/** True when the address is an existing token mint (SPL Token or Token-2022), not just a funded account. */
export async function isTokenMint(connection: Connection, address: string): Promise<boolean> {
  return isTokenMintOwner(await accountOwner(connection, address))
}
