/** $SBORN: holders pay half the launch fee. Balance is read at deploy time, no lock. */

export const SBORN_TOKEN_ADDRESS = '3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump'

/** The coin's main PumpSwap pool. DexScreener charts are addressed by pool. */
export const SBORN_PAIR_ADDRESS = '5dbnzmqaqrnqba5zdec2vzp5qdwqj23yj8dtvsbth1jn'

/** Balance at or above which a wallet pays the holder price. */
export const SBORN_HOLDER_MIN_TOKENS = 1_000_000

export function isSbornHolder(balance: number): boolean {
  return balance >= SBORN_HOLDER_MIN_TOKENS
}

/** The wallet $SBORN's curve names as its creator. It decides what /pet shows; the NFT route asks Solana itself. */
export const SBORN_CREATOR = 'FGBe9QZZ4Y3ZAAnuizgW6rVAoUqTVmRBJsR75Z6KYRco'
