/**
 * SolBorn's own coin page, sborn.solborn.xyz. It lives in code rather than in
 * Redis: nobody owns it through a wallet, nobody can claim the slug, and it
 * renders through the same coin page as every launched coin, with the same
 * live numbers and pet.
 */

import type { ProductMirror } from '@/lib/redis'
import { SBORN_HOLDER_MIN_TOKENS, SBORN_TOKEN_ADDRESS } from '@/lib/sborn'

export const HOUSE_SLUG = 'sborn'

export function isHouseSlug(slug: string): boolean {
  return slug === HOUSE_SLUG
}

const holderMin = SBORN_HOLDER_MIN_TOKENS.toLocaleString('en-US')

/** Bump when the text below changes, so share cards refresh. */
const EDITED_AT = Date.UTC(2026, 11, 23)

const HOUSE_MIRROR = {
  syncedAt: EDITED_AT,
  agent: {
    id: 'house-sborn',
    name: 'SolBorn',
    emoji: '',
    stage: 'egg',
    xp: 0,
    personality: '',
    traits: [],
    totalInteractions: 0,
    createdAt: EDITED_AT,
  },
  project: {
    id: 'house-sborn',
    name: 'SolBorn house coin',
    tagline: 'The coin that outlived the app it was made for.',
    description: 'SolBorn’s own coin on pump.fun.',
    techStack: [],
    codeSnippet: '',
    memecoinBrief: {
      ticker: 'SBORN',
      contractAddress: SBORN_TOKEN_ADDRESS,
      vibe: 'house coin',
      targetCommunity: 'people who launch on SolBorn',
      lore: 'SolBorn’s own coin.',
      edge: `Wallets holding ${holderMin} $SBORN pay half the launch fee after beta.`,
    },
    landingContent: {
      hero: {
        headline: '$SBORN',
        subhead:
          'SolBorn’s own coin. It was here before the pets, the race and the redesign. The app got rebuilt from scratch. The coin didn’t notice.',
        ctaText: 'Buy on pump.fun',
      },
      lore: [
        '$SBORN went live on pump.fun earlier in 2026, back when SolBorn was a different app. Then we tore that app down and built a launch kit in its place. Every page changed. The coin kept trading like nothing happened.',
        'Its pet is the oldest on the site. It hatched before any other coin here had a page, so it sits at the top of the house and acts like it pays the rent. It doesn’t. Nobody here pays rent. It’s a website.',
        `What it does: hold ${holderMin} $SBORN and SolBorn launches cost you half once the beta ends. That’s the whole list. We’d rather tell you that than draw a roadmap with a moon on it.`,
      ],
      faq: [
        {
          question: 'Is $SBORN a promise of anything?',
          answer: `No. It’s a memecoin. The one thing it does is halve the SolBorn launch fee after beta for wallets holding ${holderMin} or more. During beta every launch is free anyway.`,
        },
        {
          question: 'Where do the numbers on this page come from?',
          answer:
            'Straight from Solana: the pump.fun bonding curve for this address. Nothing here is typed in by us, and the pet grows from the same numbers.',
        },
        {
          question: 'Does it get a blue beta pet?',
          answer: 'No. Blue pets are for the first 50 coins launched on SolBorn during beta. $SBORN came first and doesn’t get to cut the line.',
        },
      ],
      cta: { headline: 'Launch your own' },
    },
  },
} as unknown as ProductMirror

export function houseMirror(slug: string): ProductMirror | null {
  return isHouseSlug(slug) ? HOUSE_MIRROR : null
}

export const HOUSE_WHO_MADE_IT = {
  question: 'Who made this coin?',
  answer: 'It’s SolBorn’s own coin, and this page is SolBorn’s. The coins on Discover are made by independent creators.',
}
