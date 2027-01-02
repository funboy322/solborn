/** Browser calls for /check, and the sentences shown for their errors. */

import { checkinMessage, cleanNote, NOTE_MAX, type CheckView, type Market, type RecentCheckin } from '@/lib/check'
import type { CoinMap } from '@/lib/check-map'
import { getJson, kitErrorMessage, postJson, type ApiResult } from '@/lib/kit-api'
import { OPINION_MIN_PCT, cleanOpinion, opinionMessage, type Opinion } from '@/lib/opinions'

export const lookUp = (mint: string) => getJson<CheckView>(`/api/check?mint=${encodeURIComponent(mint)}`)
export const loadMap = (mint: string) => getJson<CoinMap>(`/api/check/map?mint=${encodeURIComponent(mint)}`)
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

interface Signer {
  walletAddress: string | null
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null
}

async function signText(signer: Signer, textFor: (wallet: string, issuedAt: number) => string): Promise<ApiResult<{ wallet: string; issuedAt: number; signature: string }>> {
  const wallet = signer.walletAddress
  if (!wallet || !signer.signMessage) return { ok: false, error: 'wallet-cannot-sign' }
  const issuedAt = Date.now()
  try {
    const bytes = await signer.signMessage(new TextEncoder().encode(textFor(wallet, issuedAt)))
    return { ok: true, value: { wallet, issuedAt, signature: btoa(String.fromCharCode(...bytes)) } }
  } catch {
    return { ok: false, error: 'signature-declined' }
  }
}

/** One wallet signature over the note, then it is on the page. The words are cleaned first, so what is signed is what is shown. */
export async function checkIn(signer: Signer, mint: string, input: string): Promise<ApiResult<CheckView>> {
  const cleaned = cleanNote(input)
  if ('error' in cleaned) return { ok: false, error: cleaned.error }
  const { note } = cleaned
  const signed = await signText(signer, (wallet, at) => checkinMessage(mint, wallet, note, at))
  return signed.ok ? postJson<CheckView>('/api/check', { mint, note, ...signed.value }) : signed
}

type Opinions = { opinions: Opinion[] }

export const loadOpinions = (mint: string) => getJson<Opinions>(`/api/check/opinions?mint=${encodeURIComponent(mint)}`)

/** Signs a holder's words and posts them. Null takes the earlier ones back. */
export async function sayOpinion(signer: Signer, mint: string, input: string | null): Promise<ApiResult<Opinions>> {
  let text: string | null = null
  if (input !== null) {
    const cleaned = cleanOpinion(input)
    if ('error' in cleaned) return { ok: false, error: cleaned.error }
    text = cleaned.note
  }
  const signed = await signText(signer, (wallet, at) => opinionMessage(mint, wallet, text, at))
  return signed.ok ? postJson<Opinions>('/api/check/opinions', { mint, text, ...signed.value }) : signed
}

const MESSAGES: Record<string, string> = {
  'mint-invalid': 'That isn’t a contract address or a pump.fun link. Copy the address from the coin’s page and paste it here.',
  'not-pump': 'There is no pump.fun coin at that address. We can’t check coins from other launchpads yet.',
  'coin-nameless': 'Solana has no name for this coin yet. If it just launched, try again in a minute.',
  'check-full': 'We’ve run out of fresh checks for today. They come back at midnight UTC.',
  'not-creator': 'This wallet didn’t create the coin. Connect the one that did.',
  'note-short': 'Write a few words first.',
  'note-long': `Keep it under ${NOTE_MAX} characters.`,
  'note-link': 'No links or addresses here, please. Words only.',
  'note-sent': 'That check-in is already on the page.',
  'note-limit': 'Three check-ins a day is the limit. Come back tomorrow.',
  'opinion-holder': `Only holders can write here. This wallet has less than ${OPINION_MIN_PCT}% of the coin’s supply.`,
  'opinion-dev': 'You made this coin. Leave a dev’s note above instead.',
  'opinion-slur': 'That has a slur in it. Say it another way.',
  'opinion-sent': 'That one already went through.',
  'opinion-limit': 'Five changes a day is the limit. Come back tomorrow.',
  'opinions-full': 'This page is full, and every wallet on it holds at least as much as yours.',
  'opinion-muted': 'This wallet can’t write here any more.',
  'signature-declined': 'The wallet did not sign. Nothing was posted.',
  'auth-missing': 'The wallet did not sign. Nothing was posted.',
}

export function checkErrorMessage(error: string): string {
  return MESSAGES[error] ?? kitErrorMessage(error)
}
