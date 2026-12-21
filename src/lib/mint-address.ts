/**
 * Shape check for a Solana mint address, shared by server and client.
 * Base58 (no 0, O, I, l), 32-44 characters. It does not prove the account
 * exists; the server checks that on-chain before trusting an address.
 */

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function isMintAddress(s: unknown): s is string {
  return typeof s === 'string' && BASE58_ADDRESS.test(s)
}

/** pump.fun page for a mint, or null when the address is not valid. */
export function pumpFunCoinUrl(mint: unknown): string | null {
  return isMintAddress(mint) ? `https://pump.fun/coin/${mint}` : null
}
