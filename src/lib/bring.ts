/**
 * "Bring your coin": a page, a pet and a house for a coin that was launched
 * on pump.fun without SolBorn. Pure and client-safe; the reads are in
 * pump/chain-coin.ts and the checks in api/bring.
 */

import type { CoinStats } from '@/lib/coin-stats'
import type { Kit } from '@/lib/kit'
import { hasMarkup } from '@/lib/markup'
import { isMintAddress, pumpFunCoinUrl } from '@/lib/mint-address'

/** What the chain says a coin is called. */
export interface ChainCoin {
  name: string
  /** Upper case, no $. Any script: it is the coin's real symbol. */
  ticker: string
  description: string
}

/** GET /api/bring */
export interface BringPreview extends ChainCoin {
  mint: string
  /** The creator wallet on the coin's curve: the only one that may bring it. */
  creator: string
  stats: CoinStats
  /** Page address when this coin already has one. */
  subdomain: string | null
}

/** What the curve holds for coins older than pump.fun's creator field: nobody can prove they made one. */
export const NO_CREATOR = '11111111111111111111111111111111'

export const TAGLINE_MAX = 80
export const DESCRIPTION_MAX = 600

/** A mint address out of a pasted address or pump.fun link; null when there is none. */
export function mintFromInput(input: string): string | null {
  const text = input.trim()
  if (isMintAddress(text)) return text
  const found = input.trim().match(/^(?:https?:\/\/)?(?:www\.)?pump\.fun\/(?:coin\/)?([1-9A-HJ-NP-Za-km-z]{32,44})(?:[/?#].*)?$/)
  return found ? found[1] : null
}

/** One line of outside text: no HTML tags, no control or text-direction characters, cut at `max` characters. */
export function cleanChainText(v: unknown, max: number): string {
  if (typeof v !== 'string' || hasMarkup(v)) return ''
  const line = v
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return [...line].slice(0, max).join('').trim()
}

/** Name, ticker and description from token metadata; null without a name and a ticker. */
export function chainCoin(meta: { name?: unknown; symbol?: unknown; description?: unknown } | undefined): ChainCoin | null {
  const name = cleanChainText(meta?.name, 32)
  const ticker = cleanChainText(cleanChainText(meta?.symbol, 14).replace(/^\$+/, ''), 13)
    .replace(/[<>]/g, '')
    .toUpperCase()
  if (!name || !ticker) return null
  return { name, ticker, description: cleanChainText(meta?.description, DESCRIPTION_MAX) }
}

/**
 * The kit behind a brought coin's page. It holds only what the chain and the
 * creator said: no written lore, questions or posts. The creator can add
 * those in the editor.
 */
export function broughtKit(input: {
  id: string
  coin: ChainCoin
  mint: string
  tagline: string
  imageId?: string
  now: number
}): Kit {
  const { coin, tagline, now } = input
  return {
    id: input.id,
    idea: tagline,
    brief: {
      name: coin.name,
      ticker: coin.ticker,
      tagline,
      vibe: '',
      targetCommunity: '',
      lore: coin.description,
      edge: '',
    },
    imageId: input.imageId,
    landing: {
      hero: { headline: coin.name, subhead: '', ctaText: 'Buy on pump.fun' },
      lore: [coin.description],
      faq: [],
      cta: { headline: '', buttonText: '' },
      generatedAt: now,
      txSignature: '',
    },
    thread: { tweets: [], hashtags: [], generatedAt: now },
    createdAt: now,
    updatedAt: now,
    contractAddress: input.mint,
    pumpFunUrl: pumpFunCoinUrl(input.mint) ?? undefined,
  }
}

/** pump.fun's own copy of a coin's picture. The host is fixed; only the mint varies. */
export function pumpPictureUrl(mint: string): string {
  return `https://images.pump.fun/coin-image/${mint}?variant=600x600`
}
