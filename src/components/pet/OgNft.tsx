'use client'

/** Under a claimed OG hat: put it in the wallet as an NFT. Hidden until the server has it set up. */

import { useCoreMint } from '@/lib/hooks/useCoreMint'
import type { OgNftStatus } from '@/lib/village/og-hat'
import { MintButton } from './MintButton'

export function OgNft() {
  const core = useCoreMint<OgNftStatus>('/api/village/og/nft')
  const { status, note } = core
  if (!status || status.state === 'off' || status.state === 'no-number') return null
  return (
    <div className="mt-8 max-w-[560px] border-t border-[#DADADA] pt-5">
      {status.state === 'minted' ? (
        <p className="text-lg leading-snug">
          <strong>OG hat #{status.number} is in your wallet.</strong>{' '}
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
          <p className="text-lg leading-snug">
            <strong>Want it in your wallet too?</strong> Your number becomes an NFT. It stays in that wallet: it can’t be
            sold or sent. About 0.0025 SOL goes to Solana and Metaplex, nothing to us.
          </p>
          <div className="mt-4">
            <MintButton core={core} wallet={status.state === 'ready' ? status.wallet : null} thing="hat" />
          </div>
        </>
      )}
      {note && (
        <p role="alert" className="mt-3 text-sm font-medium">
          {note}
        </p>
      )}
    </div>
  )
}
