/** Browser calls for /check, and the sentences shown for their errors. */

import { checkinMessage, NOTE_MAX, type CheckView, type Market, type RecentCheckin } from '@/lib/check'
import { getJson, kitErrorMessage, postJson, type ApiResult } from '@/lib/kit-api'

export const lookUp = (mint: string) => getJson<CheckView>(`/api/check?mint=${encodeURIComponent(mint)}`)
export const loadRecent = () => getJson<{ recent: RecentCheckin[] }>('/api/check')

interface Pair {
  baseToken?: { address?: string }
  volume?: { h24?: number }
  txns?: { h24?: { buys?: number; sells?: number } }
}

/**
 * The day's trades from DexScreener. Asked by the visitor's browser, because
 * DexScreener gave our server no answer. 'none': it doesn't list the coin.
 */
export async function loadMarket(mint: string): Promise<Market | 'none' | 'failed'> {
  try {
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, { credentials: 'omit', signal: AbortSignal.timeout(8_000) })
    if (!res.ok) return 'failed'
    const pairs = ((await res.json()) as Pair[]).filter((p) => p.baseToken?.address === mint)
    if (pairs.length === 0) return 'none'
    const sum = (f: (p: Pair) => number | undefined) => pairs.reduce((n, p) => n + (Number(f(p)) || 0), 0)
    return { volume24h: sum((p) => p.volume?.h24), buys24h: sum((p) => p.txns?.h24?.buys), sells24h: sum((p) => p.txns?.h24?.sells) }
  } catch {
    return 'failed'
  }
}

/** One wallet signature over the note, then it is on the page. */
export async function checkIn(
  signer: { walletAddress: string | null; signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null },
  mint: string,
  note: string,
): Promise<ApiResult<CheckView>> {
  const wallet = signer.walletAddress
  if (!wallet || !signer.signMessage) return { ok: false, error: 'wallet-cannot-sign' }
  const issuedAt = Date.now()
  let signature: string
  try {
    const bytes = await signer.signMessage(new TextEncoder().encode(checkinMessage(mint, wallet, note, issuedAt)))
    signature = btoa(String.fromCharCode(...bytes))
  } catch {
    return { ok: false, error: 'signature-declined' }
  }
  return postJson<CheckView>('/api/check', { mint, wallet, note, issuedAt, signature })
}

const MESSAGES: Record<string, string> = {
  'mint-invalid': 'That isn’t a contract address or a pump.fun link. Copy the address from the coin’s page and paste it here.',
  'not-pump': 'There is no pump.fun coin at that address. We can’t check coins from other launchpads yet.',
  'coin-nameless': 'Solana has no name for this coin yet. If it just launched, try again in a minute.',
  'check-full': 'We’ve run out of fresh checks for today. They come back at midnight UTC.',
  'not-creator': 'This wallet didn’t create the coin. Connect the one that did.',
  'note-short': 'Write a few words first.',
  'note-long': `Keep it under ${NOTE_MAX} characters.`,
  'note-link': 'No links or addresses in a check-in, please. Words only.',
  'note-sent': 'That check-in is already on the page.',
  'note-limit': 'Three check-ins a day is the limit. Come back tomorrow.',
  'signature-declined': 'The wallet did not sign. Nothing was posted.',
  'auth-missing': 'The wallet did not sign. Nothing was posted.',
}

export function checkErrorMessage(error: string): string {
  return MESSAGES[error] ?? kitErrorMessage(error)
}
