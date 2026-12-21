import { Connection, PublicKey } from '@solana/web3.js'

/** Server-side mainnet connection. The private RPC URL wins over the public one. */
export function serverConnection(): Connection {
  const rpcUrl =
    process.env.HELIUS_RPC_URL ??
    process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET ??
    'https://api.mainnet-beta.solana.com'
  return new Connection(rpcUrl, 'confirmed')
}

/** True when the account exists on-chain. Throws on RPC errors so callers can fail closed. */
export async function accountExists(connection: Connection, address: string): Promise<boolean> {
  const info = await connection.getAccountInfo(new PublicKey(address))
  return info !== null
}
