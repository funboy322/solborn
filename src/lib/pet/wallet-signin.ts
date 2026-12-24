/**
 * Signing in on /pet with the wallet a coin was launched from, so its creator
 * can look after the coin's pet. The wallet signs a short text (a message,
 * not a transaction: free, moves nothing); the server checks it and keeps a
 * session. Client-safe.
 */

export const WALLET_SIGNIN_TTL_MS = 5 * 60 * 1000

export function buildPetSignInMessage(wallet: string, issuedAt: number): string {
  return [
    // Plain ASCII on purpose: some wallets rewrite curly quotes before signing,
    // and then the signature no longer matches the text the server rebuilds.
    "SolBorn: sign in to look after your coins' pets",
    'This is a message, not a transaction. It moves nothing.',
    `Wallet: ${wallet}`,
    `Issued: ${issuedAt}`,
  ].join('\n')
}

export interface PetSignIn {
  wallet: string
  issuedAt: number
  signature: string
}

/**
 * Asks the connected wallet to sign the sign-in message. Throws if it cannot.
 * `issuedAt` comes from the server, so a computer clock that is off doesn't
 * make the signature look expired.
 */
export async function signPetSignIn(
  signer: {
    walletAddress: string | null
    signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null
  },
  issuedAt: number,
): Promise<PetSignIn> {
  if (!signer.walletAddress || !signer.signMessage) throw new Error('This wallet cannot sign messages.')
  const sig = await signer.signMessage(new TextEncoder().encode(buildPetSignInMessage(signer.walletAddress, issuedAt)))
  let bin = ''
  for (const b of sig) bin += String.fromCharCode(b)
  return { wallet: signer.walletAddress, issuedAt, signature: btoa(bin) }
}
