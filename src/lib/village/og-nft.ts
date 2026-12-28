/**
 * The OG hats as NFTs on Metaplex Core. Server only.
 *
 * One secret makes everything: the collection's authority is the secret key
 * itself, and the addresses of the collection and of each hat are derived from
 * it. So hat #3 has exactly one possible address, and the chain refuses a
 * second one without us keeping a list.
 *
 * The holder pays and signs first; the authority and the hat's own key sign
 * after that, and only the transaction built here. The hat is frozen in the
 * wallet it was minted to, because the number belongs to that wallet for good.
 *
 * Byte layouts: @metaplex-foundation/mpl-core 1.10, createV2 and
 * createCollectionV2. tests/og-nft.test.ts holds bytes made by that library.
 */

import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { decodeTx, isSameLaunch } from '@/lib/pump/cosign'
import { hasValidSignature } from '@/lib/pump/verify-signature'
import { OG_SLOTS } from './og-hat'

export const CORE_PROGRAM_ID = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d')
/** Written into the NFTs, so it never follows the environment. */
const FILES = 'https://solborn.xyz/nft/og'

export interface OgKeys {
  authority: Keypair
  collection: Keypair
  hat: (n: number) => Keypair
}

/** The keys from OG_NFT_SECRET (a 64-byte secret key, base64). Null when it isn't set up. */
export async function ogKeys(secret = process.env.OG_NFT_SECRET): Promise<OgKeys | null> {
  if (!secret) return null
  let authority: Keypair
  try {
    authority = Keypair.fromSecretKey(new Uint8Array(Buffer.from(secret, 'base64')))
  } catch {
    console.error('[og-nft] OG_NFT_SECRET is not a secret key')
    return null
  }
  const hmac = await crypto.subtle.importKey('raw', new Uint8Array(authority.secretKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const derive = async (name: string) =>
    Keypair.fromSeed(new Uint8Array(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`solborn-og-nft:${name}`))))
  const [collection, ...hats] = await Promise.all(['collection', ...Array.from({ length: OG_SLOTS }, (_, i) => `hat-${i + 1}`)].map(derive))
  return {
    authority,
    collection,
    hat: (n) => {
      if (!Number.isInteger(n) || n < 1 || n > OG_SLOTS) throw new Error(`no OG hat ${n}`)
      return hats[n - 1]
    },
  }
}

const u32 = (n: number) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n)
  return b
}
const text = (s: string) => Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)])
const some = (...b: Buffer[]) => Buffer.concat([Buffer.from([1]), ...b])
/** A plugin with its default authority, which for these three is the update authority. */
const plugin = (kind: number, ...body: Buffer[]) => Buffer.concat([Buffer.from([kind]), ...body, Buffer.from([0])])
const NO_ADAPTERS = some(u32(0))

const PERMANENT_FREEZE = 5
const EDITION = 9
const MASTER_EDITION = 10

const signer = (pubkey: PublicKey, isWritable = false) => ({ pubkey, isSigner: true, isWritable })
const account = (pubkey: PublicKey, isWritable = false) => ({ pubkey, isSigner: false, isWritable })

export function createCollectionIx(keys: OgKeys, payer: PublicKey): TransactionInstruction {
  const uri = `${FILES}/collection.json`
  return new TransactionInstruction({
    programId: CORE_PROGRAM_ID,
    keys: [
      signer(keys.collection.publicKey, true),
      account(keys.authority.publicKey),
      signer(payer, true),
      account(SystemProgram.programId),
    ],
    data: Buffer.concat([
      Buffer.from([21]),
      text('SolBorn OG Hats'),
      text(uri),
      some(u32(1), plugin(MASTER_EDITION, some(u32(OG_SLOTS)), some(text('SolBorn OG Hats')), some(text(uri)))),
      NO_ADAPTERS,
    ]),
  })
}

export function createHatIx(keys: OgKeys, n: number, owner: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: CORE_PROGRAM_ID,
    keys: [
      signer(keys.hat(n).publicKey, true),
      account(keys.collection.publicKey, true),
      signer(keys.authority.publicKey),
      signer(owner, true),
      account(owner),
      account(CORE_PROGRAM_ID), // no update authority: the collection is it
      account(SystemProgram.programId),
      account(CORE_PROGRAM_ID), // no log wrapper
    ],
    data: Buffer.concat([
      Buffer.from([20, 0]),
      text(`SolBorn OG Hat #${n}`),
      text(`${FILES}/${n}.json`),
      some(u32(2), plugin(PERMANENT_FREEZE, Buffer.from([1])), plugin(EDITION, u32(n))),
      NO_ADAPTERS,
    ]),
  })
}

/** The mint, unsigned. The owner pays. */
export function hatTx(keys: OgKeys, n: number, owner: PublicKey, blockhash: string): VersionedTransaction {
  return new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: blockhash,
      instructions: [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 120_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
        createHatIx(keys, n, owner),
      ],
    }).compileToV0Message(),
  )
}

export type HatCosign =
  | { tx: VersionedTransaction }
  | { error: 'bad-transaction' | 'wallet-changed-tx' | 'wallet-not-signed' }

/** Our two signatures, only on the mint of this number to this wallet that the wallet has already signed. */
export function cosignHat(keys: OgKeys, n: number, owner: string, signedBase64: string): HatCosign {
  const got = decodeTx(signedBase64)
  if (!got) return { error: 'bad-transaction' }
  const ours = hatTx(keys, n, new PublicKey(owner), got.message.recentBlockhash)
  if (!isSameLaunch(ours.message, got.message)) return { error: 'wallet-changed-tx' }
  if (!hasValidSignature(got, owner)) return { error: 'wallet-not-signed' }
  got.sign([keys.authority, keys.hat(n)])
  return { tx: got }
}
