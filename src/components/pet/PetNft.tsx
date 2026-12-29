'use client'

/** On /pet, under a creator's coin: take its pet as an NFT. Hidden until the collection is on Solana. */

import { useCoreMint } from '@/lib/hooks/useCoreMint'
import { lookFile } from '@/lib/pet/pet-nft-art'
import type { PetNftStatus } from '@/lib/pet/pet-nft-status'
import type { PetStage } from '@/lib/pet/sprite'
import { MintButton } from './MintButton'

export function PetNft({ slug, ticker, stage, beta }: { slug: string; ticker: string; stage: PetStage; beta: boolean }) {
  const core = useCoreMint<PetNftStatus>(`/api/pet/${slug}/nft`)
  const { status, note } = core
  if (status?.state !== 'ready' && status?.state !== 'minted') return null
  const minted = status.state === 'minted'
  return (
    <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-16 pt-10">
      <h2 className="flex-[1_1_200px] text-sm font-medium text-[#555555]">(Its NFT)</h2>
      <div className="flex min-w-0 flex-[999_1_560px] flex-wrap items-start gap-x-12 gap-y-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/nft/pet/${slug}/${lookFile({ stage, beta })}`}
          alt={`$${ticker}’s pet as an NFT`}
          width={1024}
          height={1024}
          className="block h-auto w-[220px] [image-rendering:pixelated]"
        />
        <div className="min-w-0 flex-[1_1_320px]">
          <p className="text-[clamp(28px,3.4vw,44px)] font-extrabold leading-none tracking-[-0.03em] [overflow-wrap:anywhere]">
            {minted ? 'It’s in your wallet' : `Take $${ticker}’s pet with you`}
          </p>
          <p className="mt-4 max-w-[560px] text-lg leading-snug">
            {minted
              ? 'The picture keeps following the coin. Wallets can take a while to show a new one.'
              : 'You made the coin, so its pet can be yours as an NFT. The picture follows the coin: it grows as the curve sells and gets a crown if the coin graduates.'}
          </p>
          {minted ? (
            <p className="mt-4 text-lg">
              <a
                className="underline underline-offset-4"
                href={`https://core.metaplex.com/explorer/${status.address}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                See it on Solana
              </a>
            </p>
          ) : (
            <>
              <p className="mt-3 max-w-[560px] text-base leading-snug text-[#3A3A3A]">
                There’s one per coin and it stays in this wallet: it can’t be sold or sent. About 0.0025 SOL goes to Solana
                and Metaplex, nothing to us.
              </p>
              <div className="mt-5">
                <MintButton core={core} wallet={status.wallet} thing="pet" />
              </div>
            </>
          )}
          {note && (
            <p role="alert" className="mt-3 text-sm font-medium">
              {note}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
