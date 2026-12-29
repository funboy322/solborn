/** Where the signed-in wallet stands with a coin's pet NFT. Client-safe. */
export type PetNftStatus =
  | { state: 'off' | 'signed-out' | 'not-launched' | 'not-yours' }
  | { state: 'ready' | 'minted'; wallet: string; address: string }
