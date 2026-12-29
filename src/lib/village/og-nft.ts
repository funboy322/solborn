/** The OG hats as NFTs: ten numbered ones in one collection. How minting works: lib/core-nft.ts. Server only. */

import { PublicKey, type Keypair, type TransactionInstruction, type VersionedTransaction } from '@solana/web3.js'
import { CORE_PROGRAM_ID, FROZEN, assetIx, collectionIx, coreKeys, cosignMint, mintTx, plugin, some, text, u32, type Mint } from '@/lib/core-nft'
import { OG_SLOTS } from './og-hat'

export { CORE_PROGRAM_ID }
/** Written into the NFTs, so it never follows the environment. */
const FILES = 'https://solborn.xyz/nft/og'

const EDITION = 9
const MASTER_EDITION = 10

export interface OgKeys {
  authority: Keypair
  collection: Keypair
  hat: (n: number) => Keypair
}

export async function ogKeys(secret = process.env.OG_NFT_SECRET): Promise<OgKeys | null> {
  const core = await coreKeys(secret)
  if (!core) return null
  const [collection, ...hats] = await Promise.all(['collection', ...Array.from({ length: OG_SLOTS }, (_, i) => `hat-${i + 1}`)].map(core.derive))
  return {
    authority: core.authority,
    collection,
    hat: (n) => {
      if (!Number.isInteger(n) || n < 1 || n > OG_SLOTS) throw new Error(`no OG hat ${n}`)
      return hats[n - 1]
    },
  }
}

export function createCollectionIx(keys: OgKeys, payer: PublicKey): TransactionInstruction {
  const name = 'SolBorn OG Hats'
  const uri = `${FILES}/collection.json`
  return collectionIx(keys.collection.publicKey, keys.authority.publicKey, payer, {
    name,
    uri,
    plugins: [plugin(MASTER_EDITION, some(u32(OG_SLOTS)), some(text(name)), some(text(uri)))],
  })
}

export const hatMint = (keys: OgKeys, n: number): Mint => ({
  asset: keys.hat(n),
  collection: keys.collection.publicKey,
  authority: keys.authority,
  name: `SolBorn OG Hat #${n}`,
  uri: `${FILES}/${n}.json`,
  plugins: [FROZEN, plugin(EDITION, u32(n))],
})

export const createHatIx = (keys: OgKeys, n: number, owner: PublicKey): TransactionInstruction => assetIx(hatMint(keys, n), owner)

export const hatTx = (keys: OgKeys, n: number, owner: PublicKey, blockhash: string): VersionedTransaction =>
  mintTx(hatMint(keys, n), owner, blockhash)

export const cosignHat = (keys: OgKeys, n: number, owner: string, signedBase64: string) => cosignMint(hatMint(keys, n), owner, signedBase64)
