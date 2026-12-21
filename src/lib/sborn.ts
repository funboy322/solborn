/** $SBORN: holders pay half the launch fee. Balance is read at deploy time, no lock. */

export const SBORN_TOKEN_ADDRESS = '3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump'

/** Balance at or above which a wallet pays the holder price. */
export const SBORN_HOLDER_MIN_TOKENS = 1_000_000

export function isSbornHolder(balance: number): boolean {
  return balance >= SBORN_HOLDER_MIN_TOKENS
}
