/**
 * /discover — every claimed coin page, newest first; $SBORN holders first.
 * Server-rendered from Redis (30 s ISR). Pagination is ?cursor=<n>.
 */

import Link from 'next/link'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { DEFAULT_PAGE_SIZE, getDiscoverPage } from '@/lib/discover'
import { coinPageUrl } from '@/lib/kit'

export const revalidate = 30

interface Props {
  searchParams: Promise<{ cursor?: string }>
}

export default async function DiscoverPage({ searchParams }: Props) {
  const { cursor: cursorRaw } = await searchParams
  const parsed = cursorRaw ? parseInt(cursorRaw, 10) : 0
  const cursor = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
  const page = await getDiscoverPage(cursor, DEFAULT_PAGE_SIZE)
  const prevCursor = cursor > 0 ? Math.max(0, cursor - DEFAULT_PAGE_SIZE) : null

  return (
    <KitShell>
      <SiteHeader />

      <section className="pb-14 pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">(Discover)</p>
        <h1 className="text-[clamp(48px,9vw,136px)] font-black uppercase leading-[0.88] tracking-[-0.05em]">
          Launched with SolBorn
        </h1>
        {!page.unavailable && (
          <p className="mt-6 text-lg text-[#3A3A3A]">
            {page.total} {page.total === 1 ? 'coin page' : 'coin pages'}
          </p>
        )}
      </section>

      <section className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
        {page.unavailable ? (
          <p className="text-lg">Discover is offline right now. Try again later.</p>
        ) : page.items.length === 0 ? (
          <p className="text-lg">
            No coins yet. <Link href="/#kit" className="underline underline-offset-4">Launch the first one</Link>.
          </p>
        ) : (
          <ul className="flex flex-col">
            {page.items.map((item) => (
              <li key={item.subdomain}>
                <a
                  href={coinPageUrl(item.subdomain)}
                  className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-[22px] no-underline"
                >
                  <span className="text-[clamp(28px,3.6vw,48px)] font-extrabold tracking-[-0.03em]">
                    {item.ticker ? `$${item.ticker}` : item.projectName}
                  </span>
                  <span className="flex-[0_1_420px] text-base leading-normal text-[#3A3A3A]">
                    {item.projectName}
                    {item.tagline ? ` — ${item.tagline}` : ''}
                    <span className="mt-1 block text-sm text-[#555555]">
                      {item.live ? 'Live on pump.fun' : 'Not launched yet'}
                      {item.ownerIsHolder ? ' · $SBORN holder' : ''}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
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
