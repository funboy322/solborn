/**
 * SolBorn's fee for one pump.fun deploy. The server decides the amount when
 * it builds the transaction, so the client cannot change it. The fee is a
 * separate SystemProgram transfer inside the deploy transaction: if the
 * deploy fails, no fee is taken.
 */

import {
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  type TransactionInstruction,
} from '@solana/web3.js'

export const LAUNCH_FEE_SOL = 0.05

/**
 * While true, SolBorn takes no fee: the deploy transaction carries no transfer
 * to the treasury and the site says launches are free during beta. Flip to
 * false to charge LAUNCH_FEE_SOL again.
 */
export const BETA_FREE_LAUNCHES = true
/** Share of the fee that $SBORN holders do not pay. */
export const HOLDER_DISCOUNT = 0.5

export function launchFeeLamports(isHolder: boolean): number {
  const sol = isHolder ? LAUNCH_FEE_SOL * (1 - HOLDER_DISCOUNT) : LAUNCH_FEE_SOL
  return Math.round(sol * LAMPORTS_PER_SOL)
}

export function launchFeeSol(isHolder: boolean): number {
  return launchFeeLamports(isHolder) / LAMPORTS_PER_SOL
}

/** What a launch costs right now: nothing during beta, otherwise the fee above. */
export function chargedFeeLamports(isHolder: boolean): number {
  return BETA_FREE_LAUNCHES ? 0 : launchFeeLamports(isHolder)
}

export function chargedFeeSol(isHolder: boolean): number {
  return chargedFeeLamports(isHolder) / LAMPORTS_PER_SOL
}

/** Server only: reads SOLBORN_TREASURY_ADDRESS. Null when unset or invalid. */
export function getTreasury(): PublicKey | null {
  const raw = process.env.SOLBORN_TREASURY_ADDRESS?.trim()
  if (!raw) return null
  try {
    return new PublicKey(raw)
  } catch {
    return null
  }
}

export function buildFeeInstruction(
  user: PublicKey,
  treasury: PublicKey,
  lamports: number,
): TransactionInstruction {
  return SystemProgram.transfer({ fromPubkey: user, toPubkey: treasury, lamports })
}
