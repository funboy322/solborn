/**
 * A coin's pet as an NFT for the coin's creator. Server only.
 *
 * The NFT's address comes from the coin's mint address, so a coin has one pet
 * whatever page it is on. The picture and traits behind its link follow the
 * coin (api/nft/pet). How minting works: lib/core-nft.ts.
 */

import type { Keypair, PublicKey, TransactionInstruction } from '@solana/web3.js'
import { cleanChainText } from '@/lib/bring'
import { FROZEN, collectionIx, coreKeys, type Mint } from '@/lib/core-nft'
import { houseMirror } from '@/lib/house-coin'
import { isMintAddress } from '@/lib/mint-address'
import { getProductMirror, getRedis, type ProductMirror } from '@/lib/redis'

/** Written into the NFTs, so it never follows the environment. */
export const PET_FILES = 'https://solborn.xyz/api/nft/pet'
export const PET_COLLECTION_NAME = 'SolBorn Coin Pets'

export interface PetCoin {
  slug: string
  ticker: string
  mint: string
  brought: boolean
}

/** The launched coin behind a page; null when there is no page or no coin yet. */
export async function petCoin(slug: string): Promise<PetCoin | null> {
  const mirror: ProductMirror | null = houseMirror(slug) ?? (await getProductMirror(slug))
  const brief = mirror?.project?.memecoinBrief
  const mint = typeof brief?.contractAddress === 'string' ? brief.contractAddress.trim() : ''
  if (!isMintAddress(mint)) return null
  const ticker = cleanChainText(brief?.ticker, 14).replace(/^\$+/, '').toUpperCase() || slug.toUpperCase()
  return { slug, ticker, mint, brought: Boolean(brief?.brought) }
}

export interface PetKeys {
  authority: Keypair
  collection: Keypair
  pet: (mint: string) => Promise<Keypair>
}

export async function petKeys(secret = process.env.OG_NFT_SECRET): Promise<PetKeys | null> {
  const core = await coreKeys(secret)
  if (!core) return null
  return { authority: core.authority, collection: await core.derive('pets-collection'), pet: (mint) => core.derive(`pet-${mint}`) }
}

export const createPetCollectionIx = (keys: PetKeys, payer: PublicKey): TransactionInstruction =>
  collectionIx(keys.collection.publicKey, keys.authority.publicKey, payer, {
    name: PET_COLLECTION_NAME,
    uri: 'https://solborn.xyz/nft/pets/collection.json',
    plugins: [],
  })

export const petMint = async (keys: PetKeys, coin: PetCoin): Promise<Mint> => ({
  asset: await keys.pet(coin.mint),
  collection: keys.collection.publicKey,
  authority: keys.authority,
  name: `$${coin.ticker} pet`,
  uri: `${PET_FILES}/${coin.slug}`,
  plugins: [FROZEN],
})

/** Where a coin's minted pet is, kept so the coin page needs no extra read from Solana. */
const mintedKey = (mint: string) => `petnft:${mint}`

export async function rememberMinted(mint: string, address: string): Promise<void> {
  await getRedis().set(mintedKey(mint), address).catch((e) => console.warn('[pet-nft] not kept', e instanceof Error ? e.message : e))
}

export async function mintedPet(mint: string): Promise<string | null> {
  try {
    const address = await getRedis().get<string>(mintedKey(mint))
    return typeof address === 'string' ? address : null
  } catch {
    return null
  }
}
