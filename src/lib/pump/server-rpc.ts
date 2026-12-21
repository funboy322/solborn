import { Connection, PublicKey } from '@solana/web3.js'
import { isTokenMintOwner } from '@/lib/pump/pending-deploy'

/** Server-side mainnet connection. The private RPC URL wins over the public one. */
export function serverConnection(): Connection {
  const rpcUrl =
    process.env.HELIUS_RPC_URL ??
    process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET ??
    'https://api.mainnet-beta.solana.com'
  return new Connection(rpcUrl, 'confirmed')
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
