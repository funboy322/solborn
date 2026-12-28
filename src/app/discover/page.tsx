/**
 * /discover — every claimed coin page, newest first; $SBORN holders first.
 * Server-rendered from Redis; live coins show market numbers read from their
 * pump.fun bonding curves (cached 30 s). Pagination is ?cursor=<n>.
 * Above the list, today's Most loved board: coins by how many different
 * people petted them today.
 */

import Link from 'next/link'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { DEFAULT_PAGE_SIZE, getDiscoverPage } from '@/lib/discover'
import { coinPageUrl } from '@/lib/kit'
import { coinImagePath } from '@/lib/coin-image'
import { formatPct, formatSol, type CoinStats } from '@/lib/coin-stats'
import { getCoinStatsBatch } from '@/lib/pump/coin-stats-server'
import { getProductMirrorsBatch } from '@/lib/redis'
import { houseMirror } from '@/lib/house-coin'
import { isMintAddress } from '@/lib/mint-address'
import { mostLoved } from '@/lib/pet/pet-store'
import { petStage, petVariant, SHOW_FANS_FROM } from '@/lib/pet/state'
import { PetSprite } from '@/components/pet/PetBits'

const BOARD_SIZE = 5

interface LovedRow {
  slug: string
  fans: number
  label: string
  mint: string | null
}

/** Today's board with each coin's ticker and mint. Coins whose page is gone are dropped. */
async function lovedToday(): Promise<LovedRow[]> {
  const top = await mostLoved(BOARD_SIZE)
  if (top.length === 0) return []
  const stored = await getProductMirrorsBatch(top.map((t) => t.slug)).catch(() => top.map(() => null))
  return top.flatMap((t, i) => {
    const project = (houseMirror(t.slug) ?? stored[i])?.project
    if (!project) return []
    const brief = project.memecoinBrief
    const ticker = typeof brief?.ticker === 'string' && brief.ticker ? `$${brief.ticker.toUpperCase()}` : null
    const ca = typeof brief?.contractAddress === 'string' ? brief.contractAddress.trim() : ''
    return [{ slug: t.slug, fans: t.fans, label: ticker ?? project.name ?? t.slug, mint: isMintAddress(ca) ? ca : null }]
  })
}

export const revalidate = 30

interface Props {
  searchParams: Promise<{ cursor?: string }>
}

function statusLine(live: boolean, s: CoinStats | undefined): string {
  if (!live) return 'Not launched yet'
  if (!s) return 'Live on pump.fun'
  if (s.graduated) return 'Live · graduated to PumpSwap'
  const cap = s.marketCapSol !== null ? `${formatSol(s.marketCapSol)} market cap · ` : ''
  return `Live · ${cap}${formatPct(s.progressPct)} of the curve sold`
}

export default async function DiscoverPage({ searchParams }: Props) {
  const { cursor: cursorRaw } = await searchParams
  const parsed = cursorRaw ? parseInt(cursorRaw, 10) : 0
  const cursor = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
  const page = await getDiscoverPage(cursor, DEFAULT_PAGE_SIZE)
  const prevCursor = cursor > 0 ? Math.max(0, cursor - DEFAULT_PAGE_SIZE) : null
  const loved = await lovedToday()
  // Live coins get the full row. Pages that never launched sit in a short list below, so the
  // first thing a visitor sees is coins that trade, not a wall of drafts.
  const live = page.items.filter((it) => it.live)
  const saved = page.items.filter((it) => !it.live)
  const onePage = cursor === 0 && page.nextCursor === null
  const stats = await getCoinStatsBatch([
    ...new Set([...page.items.flatMap((it) => (it.mint ? [it.mint] : [])), ...loved.flatMap((l) => (l.mint ? [l.mint] : []))]),
  ])

  return (
    <KitShell>
      <SiteHeader />

      <section className="pb-14 pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">(Discover)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          Coins on SolBorn
        </h1>
        {!page.unavailable && (
          <p className="mt-6 text-lg text-[#3A3A3A]">
            {onePage
              ? `${live.length} live on pump.fun${saved.length ? ` · ${saved.length} saved ${saved.length === 1 ? 'page' : 'pages'}` : ''}`
              : `${page.total} ${page.total === 1 ? 'coin page' : 'coin pages'}`}
          </p>
        )}
      </section>

      <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-16 pt-10">
        <div className="flex-[1_1_200px]">
          <h2 className="text-sm font-medium text-[#555555]">(Most loved today)</h2>
          <p className="mt-3 max-w-[300px] text-sm leading-snug text-[#3A3A3A]">
            Coins by how many different people petted them today. Clicking twice doesn&apos;t count twice. Resets at
            midnight UTC.
          </p>
        </div>
        <div className="min-w-0 flex-[999_1_560px]">
          {loved.length === 0 ? (
            <p className="m-0 text-lg">Nobody has petted a coin yet today. Open any coin page and press Pet.</p>
          ) : (
            <ol className="flex flex-col">
              {loved.map((row, i) => {
                const s = row.mint ? stats[row.mint] : undefined
                return (
                  <li key={row.slug}>
                    <a
                      href={coinPageUrl(row.slug)}
                      className="flex items-center gap-5 border-b border-[#DADADA] py-3 no-underline"
                    >
                      <span className="w-8 flex-none text-base font-bold text-[#555555]">#{i + 1}</span>
                      <span className="block h-14 w-14 flex-none border-[1.5px] border-[#0A0A0A]">
                        <PetSprite
                          stage={petStage(Boolean(row.mint), s ?? null)}
                          mood="happy"
                          variant={petVariant(row.slug)}
                          frame={0}
                        />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[clamp(22px,2.4vw,32px)] font-extrabold tracking-[-0.03em]">
                        {row.label}
                      </span>
                      {row.fans >= SHOW_FANS_FROM && (
                        <span className="flex-none text-base text-[#3A3A3A]">
                          {row.fans.toLocaleString('en-US')} people
                        </span>
                      )}
                    </a>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </section>

      <section className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
        {page.unavailable ? (
          <p className="text-lg">Discover is offline right now. Try again later.</p>
        ) : page.items.length === 0 ? (
          <p className="text-lg">
            No coins yet. <Link href="/#kit" className="underline underline-offset-4">Launch the first one</Link>.
          </p>
        ) : (
          <>
          {live.length === 0 && (
            <p className="text-lg">
              No live coins on this page yet. <Link href="/#kit" className="underline underline-offset-4">Launch one</Link>.
            </p>
          )}
          <ul className="flex flex-col">
            {live.map((item) => (
              <li key={item.subdomain}>
                <a
                  href={coinPageUrl(item.subdomain)}
                  className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-[22px] no-underline"
                >
                  <span className="flex min-w-0 items-center gap-5">
                    {item.imageId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coinImagePath(item.imageId)}
                        alt=""
                        loading="lazy"
                        className="h-[clamp(48px,5vw,72px)] w-[clamp(48px,5vw,72px)] flex-none object-cover"
                      />
                    ) : null}
                    <span className="text-[clamp(28px,3.6vw,48px)] font-extrabold tracking-[-0.03em] [overflow-wrap:anywhere]">
                      {item.ticker ? `$${item.ticker}` : item.projectName}
                    </span>
                  </span>
                  <span className="flex-[0_1_420px] text-base leading-normal text-[#3A3A3A]">
                    {item.projectName}
                    {item.tagline ? ` — ${item.tagline}` : ''}
                    <span className="mt-1 block text-sm text-[#555555]">
                      {statusLine(item.live, item.mint ? stats[item.mint] : undefined)}
                      {item.ownerIsHolder ? ' · $SBORN holder' : ''}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          {saved.length > 0 && (
            <div className="mt-10">
              <h2 className="text-sm font-medium text-[#555555]">(Saved, not launched)</h2>
              <p className="mt-3 max-w-[520px] text-sm leading-snug text-[#3A3A3A]">
                Someone made the page and hasn’t launched the coin. There is nothing to buy yet.
              </p>
              <p className="mt-3 text-base leading-relaxed text-[#3A3A3A]">
                {saved.map((item, i) => (
                  <span key={item.subdomain}>
                    {i > 0 ? ' · ' : ''}
                    <a href={coinPageUrl(item.subdomain)} className="underline underline-offset-4">
                      {item.ticker ? `$${item.ticker}` : item.projectName}
                    </a>
                  </span>
                ))}
              </p>
            </div>
          )}
          </>
        )}

        {(prevCursor !== null || page.nextCursor !== null) && (
          <nav aria-label="Pages" className="mt-10 flex gap-6 text-base font-medium">
            {prevCursor !== null && (
              <Link href={prevCursor === 0 ? '/discover' : `/discover?cursor=${prevCursor}`} className="underline underline-offset-4">
                Newer
              </Link>
            )}
            {page.nextCursor !== null && (
              <Link href={`/discover?cursor=${page.nextCursor}`} className="underline underline-offset-4">
                Older
              </Link>
            )}
          </nav>
        )}
      </section>

      <SiteFooter />
    </KitShell>
  )
}
