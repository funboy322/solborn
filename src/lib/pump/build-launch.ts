/**
 * Builds the unsigned pump.fun deploy transaction: create (or create plus
 * dev-buy) and SolBorn's fee transfer, in one v0 transaction paid by the user.
 * Only the mint's public key is used here; the wallet signs first, then
 * /api/pump/cosign adds the mint's signature.
 */

import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from '@solana/web3.js'
import { NATIVE_MINT } from '@solana/spl-token'
import { OnlinePumpSdk, PumpSdk, getBuyTokenAmountFromSolAmount } from '@pump-fun/pump-sdk'
// @coral-xyz/anchor re-exports BN with proper types, avoids @types/bn.js dep.
import { BN } from '@coral-xyz/anchor'
import { buildFeeInstruction } from '@/lib/launch-fee'

/** Solana's limit for one serialized transaction. */
export const MAX_TX_BYTES = 1232

export interface BuildLaunchInput {
  connection: Connection
  mint: PublicKey
  user: PublicKey
  name: string
  symbol: string
  uri: string
  /** SOL for the initial dev-buy in the same tx. 0 = create-only. */
  devBuySol: number
  /** SolBorn's fee: where it goes and how much. null = no fee (free beta launches). */
  fee: { treasury: PublicKey; lamports: number } | null
}

export interface BuiltLaunch {
  tx: VersionedTransaction
  blockhash: string
  lastValidBlockHeight: number
  /** Raw token amount (decimals included) from the dev-buy; null if none. */
  estimatedTokens: string | null
}

export async function buildLaunchTransaction(input: BuildLaunchInput): Promise<BuiltLaunch> {
  const { connection, mint, user, name, symbol, uri, devBuySol, fee } = input
  // Free launches say so with fee: null. A zero or malformed amount is a bug, not a free launch.
  if (fee && (!Number.isSafeInteger(fee.lamports) || fee.lamports <= 0)) throw new Error('invalid-fee')
  const instructions: TransactionInstruction[] = []
  let estimatedTokens: string | null = null

  if (devBuySol > 0) {
    // Create plus dev-buy needs Global and FeeConfig from chain so the token
    // amount matches the current bonding-curve parameters.
    const onlineSdk = new OnlinePumpSdk(connection)
    const [global, feeConfig] = await Promise.all([
      onlineSdk.fetchGlobal(),
      onlineSdk.fetchFeeConfig(),
    ])
    const quoteAmount = new BN(Math.floor(devBuySol * LAMPORTS_PER_SOL))
    const tokenAmount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: null,
      bondingCurve: null,
      amount: quoteAmount,
      quoteMint: NATIVE_MINT,
    })
    estimatedTokens = tokenAmount.toString()

    // V1 create+buy is smaller than V2 and fits one transaction without a
    // lookup table.
    const sdk = new PumpSdk()
    const buyInstructions = await sdk.createAndBuyInstructions({
      global,
      mint,
      name,
      symbol,
      uri,
      creator: user,
      user,
      amount: tokenAmount,
      solAmount: quoteAmount,
    })
    instructions.push(...buyInstructions)
  } else {
    const sdk = new PumpSdk()
    instructions.push(
      await sdk.createV2Instruction({
        mint,
        name,
        symbol,
        uri,
        creator: user,
        user,
        mayhemMode: false,
      }),
    )
  }

  if (fee) instructions.push(buildFeeInstruction(user, fee.treasury, fee.lamports))

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
  const message = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message()

  return {
    tx: new VersionedTransaction(message),
    blockhash,
    lastValidBlockHeight,
    estimatedTokens,
  }
}
