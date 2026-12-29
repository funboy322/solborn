/**
 * NFTs on Metaplex Core, for the OG hats and the coin pets. Server only.
 *
 * One secret makes everything: the authority of our collections is the secret
 * key itself, and every other address is derived from it. So each hat and each
 * coin's pet has exactly one possible address, and the chain refuses a second
 * one without us keeping a list.
 *
 * The holder pays and signs first; the authority and the NFT's own key sign
 * after that, and only the transaction built here. Each NFT is frozen in the
 * wallet it was minted to.
 *
 * Byte layouts: @metaplex-foundation/mpl-core 1.10, createV2 and
 * createCollectionV2. tests/og-nft.test.ts holds bytes made by that library.
 */

import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { decodeTx, isSameLaunch, type CosignError } from '@/lib/pump/cosign'
import { hasValidSignature } from '@/lib/pump/verify-signature'

export const CORE_PROGRAM_ID = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d')

export interface CoreKeys {
  authority: Keypair
  /** The one key for this name. The same name always gives the same key. */
  derive: (name: string) => Promise<Keypair>
}

/** The keys from OG_NFT_SECRET (a 64-byte secret key, base64). Null when it isn't set up. */
export async function coreKeys(secret = process.env.OG_NFT_SECRET): Promise<CoreKeys | null> {
  if (!secret) return null
  let authority: Keypair
  try {
    authority = Keypair.fromSecretKey(new Uint8Array(Buffer.from(secret, 'base64')))
  } catch {
    console.error('[core-nft] OG_NFT_SECRET is not a secret key')
    return null
  }
  const hmac = await crypto.subtle.importKey('raw', new Uint8Array(authority.secretKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return {
    authority,
    // The prefix is from when only the hats existed. Changing it would move every address.
    derive: async (name) =>
      Keypair.fromSeed(new Uint8Array(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`solborn-og-nft:${name}`)))),
  }
}

export const u32 = (n: number) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n)
  return b
}
export const text = (s: string) => Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)])
export const some = (...b: Buffer[]) => Buffer.concat([Buffer.from([1]), ...b])
/** A plugin with its default authority, which for the ones used here is the update authority. */
export const plugin = (kind: number, ...body: Buffer[]) => Buffer.concat([Buffer.from([kind]), ...body, Buffer.from([0])])
const plugins = (list: Buffer[]) => (list.length ? some(u32(list.length), ...list) : Buffer.from([0]))
const NO_ADAPTERS = some(u32(0))

/** Frozen where it is, until the update authority says otherwise. */
export const FROZEN = plugin(5, Buffer.from([1]))

const signer = (pubkey: PublicKey, isWritable = false) => ({ pubkey, isSigner: true, isWritable })
const account = (pubkey: PublicKey, isWritable = false) => ({ pubkey, isSigner: false, isWritable })

export interface Named {
  name: string
  uri: string
  plugins: Buffer[]
}

export function collectionIx(collection: PublicKey, authority: PublicKey, payer: PublicKey, it: Named): TransactionInstruction {
  return new TransactionInstruction({
    programId: CORE_PROGRAM_ID,
    keys: [signer(collection, true), account(authority), signer(payer, true), account(SystemProgram.programId)],
    data: Buffer.concat([Buffer.from([21]), text(it.name), text(it.uri), plugins(it.plugins), NO_ADAPTERS]),
  })
}

export interface Mint extends Named {
  asset: Keypair
  collection: PublicKey
  authority: Keypair
}

export function assetIx(mint: Mint, owner: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: CORE_PROGRAM_ID,
    keys: [
      signer(mint.asset.publicKey, true),
      account(mint.collection, true),
      signer(mint.authority.publicKey),
      signer(owner, true),
      account(owner),
      account(CORE_PROGRAM_ID), // no update authority: the collection is it
      account(SystemProgram.programId),
      account(CORE_PROGRAM_ID), // no log wrapper
    ],
    data: Buffer.concat([Buffer.from([20, 0]), text(mint.name), text(mint.uri), plugins(mint.plugins), NO_ADAPTERS]),
  })
}

/** The mint, unsigned. The owner pays. */
export function mintTx(mint: Mint, owner: PublicKey, blockhash: string): VersionedTransaction {
  return new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: blockhash,
      instructions: [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 120_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
        assetIx(mint, owner),
      ],
    }).compileToV0Message(),
  )
}

/** Our two signatures, only on this very mint to this wallet, and only once the wallet has signed it. */
export function cosignMint(mint: Mint, owner: string, signedBase64: string): { tx: VersionedTransaction } | { error: CosignError } {
  const got = decodeTx(signedBase64)
  if (!got) return { error: 'bad-transaction' }
  const ours = mintTx(mint, new PublicKey(owner), got.message.recentBlockhash)
  if (!isSameLaunch(ours.message, got.message)) return { error: 'wallet-changed-tx' }
  if (!hasValidSignature(got, owner)) return { error: 'wallet-not-signed' }
  got.sign([mint.authority, mint.asset])
  return { tx: got }
}
