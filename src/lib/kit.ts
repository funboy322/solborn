/**
 * A launch kit: one creator's coin, before and after deploy.
 *
 * Kits live in the browser (kit-store) until the creator claims an
 * address; then a public mirror is written to Redis. The mirror keeps the
 * older ProductMirror shape (agent + project) because the claim, sync and
 * prepare-create routes and the coin page read it. The agent part is a
 * fixed stub until Plan 3 removes agents.
 */

import { KIT_VOICE, projectFromBrief, type KitBrief } from '@/lib/ai/kit-prompt'
import { isImageId } from '@/lib/coin-image'
import { isMintAddress, pumpFunCoinUrl } from '@/lib/mint-address'
import type { ProductMirror } from '@/lib/redis'
import type { GeneratedProject, LandingContent, LaunchTweetThread } from '@/lib/types'

export interface Kit {
  id: string
  /** The creator's original sentence. */
  idea: string
  brief: KitBrief
  /** Picture drawn for the coin; pump.fun shows it once the coin is live. */
  imageId?: string
  landing: LandingContent
  thread: LaunchTweetThread
  createdAt: number
  /** Last creator edit. Compared with syncedAt to offer a Republish. */
  updatedAt: number
  /** Set once the claim succeeds. */
  subdomain?: string
  ownerWallet?: string
  /** Last successful mirror write (claim or sync). 0 or missing = page is stale. */
  syncedAt?: number
  contractAddress?: string
  pumpFunUrl?: string
  deployedAt?: number
}

const STUB_TRAITS = {
  curiosity: 0,
  solanaKnowledge: 0,
  codingSkill: 0,
  creativity: 0,
  founderMindset: 0,
}

export function newKitId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
}

/** Default page address: the ticker in lower case, padded to the 3-character minimum. */
export function suggestSubdomain(ticker: string): string {
  const base = ticker.toLowerCase().replace(/[^a-z0-9]/g, '')
  return (base.length >= 3 ? base : `${base}coin`).slice(0, 32)
}

export function kitProject(kit: Kit): GeneratedProject {
  const base = projectFromBrief(kit.brief)
  return {
    ...base,
    id: kit.id,
    landingContent: kit.landing,
    launchThread: kit.thread,
    subdomain: kit.subdomain,
    memecoinBrief: {
      ticker: kit.brief.ticker,
      vibe: kit.brief.vibe,
      targetCommunity: kit.brief.targetCommunity,
      lore: kit.brief.lore,
      edge: kit.brief.edge,
      contractAddress: kit.contractAddress,
      pumpFunUrl: kit.pumpFunUrl,
      imageId: kit.imageId,
    },
  }
}

export function kitMirror(kit: Kit, ownerWallet: string): ProductMirror {
  return {
    syncedAt: Date.now(),
    agent: {
      id: kit.id,
      name: kit.brief.name,
      emoji: '🪙',
      stage: 'adult',
      xp: 0,
      personality: KIT_VOICE.personality,
      traits: STUB_TRAITS,
      totalInteractions: 0,
      createdAt: kit.createdAt,
      walletAddress: ownerWallet,
    },
    project: kitProject(kit),
  }
}

/** Rebuild a kit from its public mirror (opening a claimed kit on a new device). */
export function kitFromMirror(subdomain: string, mirror: ProductMirror): Kit | null {
  const p = mirror.project
  const mb = p.memecoinBrief
  if (!mb?.ticker || !p.landingContent || !p.launchThread) return null
  return {
    id: p.id,
    idea: p.tagline ?? '',
    brief: {
      name: p.name,
      ticker: mb.ticker,
      tagline: p.tagline ?? '',
      vibe: mb.vibe,
      targetCommunity: mb.targetCommunity,
      lore: mb.lore,
      edge: mb.edge,
    },
    imageId: isImageId(mb.imageId) ? mb.imageId : undefined,
    landing: p.landingContent,
    thread: p.launchThread,
    createdAt: mirror.agent.createdAt,
    updatedAt: mirror.syncedAt,
    subdomain,
    ownerWallet: mirror.agent.walletAddress,
    syncedAt: mirror.syncedAt,
    // Only a valid address counts, and the link is rebuilt from it, never read from the mirror.
    contractAddress: isMintAddress(mb.contractAddress) ? mb.contractAddress : undefined,
    pumpFunUrl: pumpFunCoinUrl(mb.contractAddress) ?? undefined,
  }
}

/** The thread as one block of text: posts separated by ---, hashtags on the last post. */
export function threadAsText(thread: LaunchTweetThread): string {
  const tags = thread.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')
  const posts = [...thread.tweets]
  if (tags && posts.length > 0) posts[posts.length - 1] = `${posts[posts.length - 1]}\n\n${tags}`
  return posts.join('\n\n---\n\n')
}

/** Public coin page. Subdomains only resolve in production; locally use the internal route. */
export function coinPageUrl(subdomain: string, production = process.env.NODE_ENV === 'production'): string {
  return production ? `https://${subdomain}.solborn.xyz` : `/p/${subdomain}`
}
