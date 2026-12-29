/**
 * Public tenant page — server-rendered from the Upstash mirror.
 *
 * Middleware rewrites <slug>.solborn.xyz → /p/<slug>, then this page reads
 * the mirror, renders the product page in read-only mode, and stops. No
 * Edit / Generate buttons, no demo controls, no zustand store access.
 *
 * Why server-rendered: visitors don't have the project in their browser's
 * local store. The server is the only place that holds enough data to
 * paint the page. Cache the render at the edge for 60s — frequent enough
 * that the owner's "Republish" feels close to real-time, light enough on
 * Redis quota that a viral post won't burn the free tier.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { KitShell } from '@/components/kit/KitShell'
import { CopyButton } from '@/components/kit/CopyButton'
import { isMintAddress } from '@/lib/mint-address'
import { getProductMirror, isRedisConfigured, type ProductMirror } from '@/lib/redis'
import { coinImagePath, isImageId } from '@/lib/coin-image'
import { formatPct, formatSol } from '@/lib/coin-stats'
import { getCoinPageStats, getLastActivityAt, type CoinPageStats } from '@/lib/pump/coin-stats-server'
import { CoinPet } from '@/components/pet/CoinPet'
import { ReportPicture } from '@/components/pet/ReportPicture'
import { creatorCareLine, fedHearts, idleSince, moodLine, petMood, petStage, petVariant, stageLabel } from '@/lib/pet/state'
import { coinCareAt } from '@/lib/pet/tama-store'
import { petCounts } from '@/lib/pet/pet-store'
import { mintedPet } from '@/lib/pet/pet-nft'
import { betaNumber, BETA_PET_SLOTS } from '@/lib/pet/beta'
import { HOUSE_WHO_MADE_IT, houseMirror, isHouseSlug } from '@/lib/house-coin'

interface Props {
  params: Promise<{ subdomain: string }>
}

/**
 * Refresh window between Redis lookups, in seconds. Owner's "Republish"
 * propagates within this window worst-case.
 */
export const revalidate = 60

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { subdomain } = await params
  const house = houseMirror(subdomain)
  if (!house && !isRedisConfigured()) return { title: subdomain }
  const mirror = house ?? (await getProductMirror(subdomain).catch(() => null))
  if (!mirror?.project) return { title: 'Coin not found', robots: { index: false } }
  const name = mirror.project.name || subdomain
  const desc = mirror.project.tagline ?? mirror.project.description
  const ticker = mirror.project.memecoinBrief?.ticker
  const titleWithTicker = typeof ticker === 'string' && ticker ? `$${ticker.toUpperCase()} · ${name}` : name
  const ogImage = `https://solborn.xyz/api/og/product/${subdomain}?v=${mirror.syncedAt}`
  return {
    title: titleWithTicker,
    description: desc,
    openGraph: {
      title: titleWithTicker,
      description: desc,
      url: `https://${subdomain}.solborn.xyz/`,
      type: 'website',
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${name} on SolBorn`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: titleWithTicker,
      description: desc,
      images: [ogImage],
    },
    alternates: { canonical: `https://${subdomain}.solborn.xyz/` },
  }
}

const WHO_MADE_IT = {
  question: 'Who made this coin?',
  answer:
    'An independent creator using SolBorn. SolBorn makes the page and the launch tools; it does not run or back the coin.',
}

const WHO_MADE_IT_BROUGHT = {
  question: 'Who made this coin?',
  answer:
    'An independent creator, on pump.fun. They added this page by signing with the wallet pump.fun lists as the coin’s creator. SolBorn did not launch the coin and does not run or back it.',
}

function defaultSteps(ticker: string) {
  return [
    { title: 'Get a Solana wallet', body: 'Phantom, Solflare, Backpack or any other Solana wallet, on desktop or mobile.' },
    { title: 'Add some SOL', body: 'Buy it in the wallet or send it from an exchange.' },
    { title: 'Open it on pump.fun', body: 'Use the Buy button on this page so the address is right.' },
    { title: `Swap SOL for $${ticker}`, body: 'Check the amount in your wallet before you sign.' },
  ]
}

/** Mirror data is unchecked client JSON: keep only non-empty strings. */
function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null
}

function offline() {
  return (
    <KitShell>
      <p className="py-24 text-lg">Coin pages are offline right now. Try again later.</p>
    </KitShell>
  )
}

const rowClass = 'flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-[22px]'
const sectionLabel = 'text-sm font-medium text-[#555555]'
const statClass = 'm-0 text-[clamp(26px,3.2vw,44px)] font-extrabold tracking-[-0.03em]'
const statNote = 'm-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]'

const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

/** "14:03:27" in UTC. */
const readTime = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 19) : 'an unknown time')

/** Market numbers read from the bonding curve, in the page's own row layout. */
function MarketSection({ stats }: { stats: CoinPageStats }) {
  return (
    <section className="border-t-[1.5px] border-[#0A0A0A] pb-20 pt-10">
      <div className="mb-4 flex flex-wrap justify-between gap-x-8 gap-y-3">
        <h2 className={sectionLabel}>(Market)</h2>
        <p className="m-0 max-w-[360px] text-sm leading-snug">
          Read from Solana at {readTime(stats.readAt)} UTC.
        </p>
      </div>
      <ul className="flex flex-col">
        {stats.graduated ? (
          <li className={rowClass}>
            <p className={statClass}>Graduated</p>
            <p className={statNote}>
              The bonding curve filled up and trading moved to the PumpSwap pool. Live price is on pump.fun.
            </p>
          </li>
        ) : (
          <>
            {stats.marketCapSol !== null && (
              <li className={rowClass}>
                <p className={statClass}>{formatSol(stats.marketCapSol)}</p>
                <p className={statNote}>Market cap at the current bonding curve price.</p>
              </li>
            )}
            <li className={rowClass}>
              <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
                <p className={statClass}>{formatPct(stats.progressPct)} sold</p>
                <div
                  className="h-2 w-full max-w-[420px] bg-[#EAEAEA]"
                  role="progressbar"
                  aria-label="Bonding curve sold"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(stats.progressPct)}
                >
                  <div className="h-full bg-[#6B2FD9]" style={{ width: `${Math.max(1, stats.progressPct)}%` }} />
                </div>
              </div>
              <p className={statNote}>Of the tokens on the bonding curve. At 100% the coin graduates to PumpSwap.</p>
            </li>
          </>
        )}
        {stats.creatorPct !== null && (
          <li className={rowClass}>
            <p className={statClass}>{formatPct(stats.creatorPct)}</p>
            <p className={statNote}>
              Of the supply sits in the creator&apos;s wallet,{' '}
              <a
                href={`https://solscan.io/account/${stats.creator}`}
                className="underline underline-offset-4"
                target="_blank"
                rel="noopener noreferrer"
              >
                {shortAddress(stats.creator)}
              </a>
              .
            </p>
          </li>
        )}
      </ul>
    </section>
  )
}

export default async function PublicSubdomainPage({ params }: Props) {
  const { subdomain } = await params

  let mirror: ProductMirror | null = houseMirror(subdomain)
  if (!mirror && !isRedisConfigured()) return offline()
  try {
    mirror ??= await getProductMirror(subdomain)
  } catch (e) {
    console.error('[coin page] mirror read failed', e instanceof Error ? e.message : e)
    return offline()
  }
  if (!mirror) return notFound()

  const { project } = mirror
  if (!project) return notFound()
  const brief = project.memecoinBrief
  const landing = project.landingContent
  const projectName = str(project.name) ?? subdomain
  const ticker = (str(brief?.ticker) ?? projectName).toUpperCase()
  // Never use the stored brief.pumpFunUrl: build the link from a validated address only.
  const contract = typeof brief?.contractAddress === 'string' ? brief.contractAddress.trim() : ''
  const ca = isMintAddress(contract) ? contract : null
  const pumpUrl = ca ? `https://pump.fun/coin/${ca}` : null
  const imageId = isImageId(brief?.imageId) ? brief.imageId : null
  const [stats, lastActivityAt, counts, beta, careAt, nft] = await Promise.all([
    ca ? getCoinPageStats(ca) : Promise.resolve(null),
    ca ? getLastActivityAt(ca) : Promise.resolve(null),
    petCounts(subdomain),
    ca && !isHouseSlug(subdomain) && !brief?.brought ? betaNumber(subdomain) : Promise.resolve(null),
    ca ? coinCareAt(subdomain) : Promise.resolve(null),
    ca ? mintedPet(ca) : Promise.resolve(null),
  ])
  const idleMs = idleSince(lastActivityAt)
  const stage = petStage(Boolean(ca), stats)
  const subhead = str(landing?.hero?.subhead) || str(project.tagline) || str(project.description)
  const landingLore = Array.isArray(landing?.lore)
    ? landing.lore.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : []
  const lore = landingLore.length
    ? landingLore
    : [str(brief?.lore) || str(project.description)].filter((p): p is string => !!p)
  // A coin whose creator wrote only a description shows it once, under the ticker.
  const loreShown = lore.filter((p) => p !== subhead)
  const landingSteps = Array.isArray(landing?.howToBuy)
    ? landing.howToBuy
        .filter((s) => str(s?.title) && str(s?.body))
        .map((s) => ({ title: s.title, body: s.body }))
    : []
  const steps = landingSteps.length ? landingSteps : defaultSteps(ticker)
  const landingFaq = Array.isArray(landing?.faq)
    ? landing.faq.filter((i) => str(i?.question) && str(i?.answer))
    : []
  const faq = [...landingFaq, isHouseSlug(subdomain) ? HOUSE_WHO_MADE_IT : brief?.brought ? WHO_MADE_IT_BROUGHT : WHO_MADE_IT]
  const extraRisk = str(landing?.riskDisclosure)
  const pageUrl = `https://${subdomain}.solborn.xyz`
  const shareHref = `https://x.com/intent/tweet?text=${encodeURIComponent(
    `$${ticker} — ${str(project.tagline) ?? projectName}`,
  )}&url=${encodeURIComponent(pageUrl)}`

  return (
    <KitShell>
      <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 pt-7 text-sm leading-snug">
        <span className="font-bold">{subdomain}.solborn.xyz</span>
        <span className="text-[#555555]">Solana · pump.fun</span>
        <a href="https://solborn.xyz" className="text-[#555555] underline underline-offset-4">
          Made with SolBorn
        </a>
      </header>

      <section className="pb-[clamp(56px,7vw,96px)] pt-[clamp(56px,8vw,112px)]">
        <p className="mb-3 text-sm text-[#555555]">({projectName})</p>
        <h1 className="text-[clamp(64px,15vw,232px)] font-black uppercase leading-[0.85] tracking-[-0.055em] [overflow-wrap:anywhere]">
          {`$${ticker}`}
        </h1>
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-10">
          <div className="min-w-0 flex-[999_1_520px]">
            {subhead && (
              <p className="mt-7 max-w-[640px] text-[clamp(22px,2.4vw,32px)] font-medium leading-[1.2] tracking-[-0.02em]">
                {subhead}
              </p>
            )}
            <div className="mt-12 flex flex-wrap items-stretch gap-3">
              {ca ? (
                <div className="flex min-h-[60px] min-w-0 max-w-[620px] flex-[1_1_420px] items-center justify-between gap-4 bg-[#6B2FD9] pl-5 text-white">
                  <div className="min-w-0">
                    <div className="text-xs text-[#EEF2FF]">Contract address</div>
                    <div className="truncate text-base font-bold">{ca}</div>
                  </div>
                  <CopyButton
                    text={ca}
                    className="min-h-[60px] flex-none bg-[#0A0A0A] px-[22px] text-[15px] font-bold text-white"
                  />
                </div>
              ) : (
                <p className="max-w-[620px] flex-[1_1_420px] bg-[#F2F2F2] p-5 text-base leading-normal">
                  Not launched yet. Do not buy anything that claims to be {`$${ticker}`} until the contract
                  address appears here.
                </p>
              )}
              {pumpUrl && (
                <a
                  href={pumpUrl}
                  className="inline-flex min-h-[60px] items-center bg-[#0A0A0A] px-7 text-base font-bold text-white no-underline hover:text-white"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Buy on pump.fun
                </a>
              )}
              <a
                href={shareHref}
                className="inline-flex min-h-[60px] items-center border-[1.5px] border-[#0A0A0A] px-7 text-base font-bold no-underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                Share on X
              </a>
            </div>
          </div>
          {imageId && (
            <div className="mt-7 flex w-[clamp(220px,28vw,380px)] flex-none flex-col items-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coinImagePath(imageId)}
                alt={`$${ticker}`}
                width={1024}
                height={1024}
                className="aspect-square w-full object-cover"
              />
              <ReportPicture imageId={imageId} slug={subdomain} />
            </div>
          )}
        </div>
      </section>

      {stats && <MarketSection stats={stats} />}

      <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-20 pt-10">
        <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>(Pet)</h2>
        <div className="min-w-0 flex-[999_1_560px]">
          <CoinPet
            subdomain={subdomain}
            ticker={ticker}
            stage={stage}
            mood={petMood(stage, idleMs)}
            variant={petVariant(subdomain)}
            fed={fedHearts(stage, idleMs)}
            fans={counts.fans}
            rank={counts.rank}
            stageText={stageLabel(stage, stats)}
            moodText={moodLine(stage, ticker, idleMs)}
            beta={beta}
            betaSlots={BETA_PET_SLOTS}
            careText={creatorCareLine(careAt)}
            nft={nft}
            creatorLink={Boolean(ca) && !isHouseSlug(subdomain)}
          />
        </div>
      </section>

      {loreShown.length > 0 && (
        <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-20 pt-10">
          <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>(Lore)</h2>
          <div className="flex min-w-0 max-w-[820px] flex-[999_1_560px] flex-col gap-6 text-[clamp(20px,1.9vw,26px)] leading-[1.4] tracking-[-0.01em]">
            {loreShown.map((p, i) => (
              <p key={i} className="m-0">{p}</p>
            ))}
          </div>
        </section>
      )}

      <section className="border-t-[1.5px] border-[#0A0A0A] pb-20 pt-10">
        <div className="mb-4 flex flex-wrap justify-between gap-x-8 gap-y-3">
          <h2 className={sectionLabel}>(How to buy)</h2>
          <p className="m-0 max-w-[360px] text-sm leading-snug">Always check the contract address above before you buy.</p>
        </div>
        <ol className="flex flex-col">
          {steps.map((s, i) => (
            <li key={`${i}-${s.title}`} className={rowClass}>
              <h3 className="text-[clamp(26px,3.2vw,44px)] font-extrabold tracking-[-0.03em]">{s.title}</h3>
              <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-wrap gap-x-16 gap-y-6 border-t-[1.5px] border-[#0A0A0A] pb-20 pt-10">
        <h2 className={`flex-[1_1_200px] ${sectionLabel}`}>(FAQ)</h2>
        <dl className="flex min-w-0 max-w-[820px] flex-[999_1_560px] flex-col gap-7">
          {faq.map((item, i) => (
            <div key={`${i}-${item.question}`}>
              <dt className="text-xl font-bold tracking-[-0.01em]">{item.question}</dt>
              <dd className="ml-0 mt-1.5 text-base leading-normal text-[#3A3A3A]">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="flex flex-wrap justify-between gap-x-8 gap-y-3 border-t-[1.5px] border-[#0A0A0A] pb-10 pt-6 text-[13px] leading-normal text-[#555555]">
        <p className="m-0 max-w-[560px]">
          Memecoin. Extremely high risk, most go to zero. Not financial advice. Only buy what you can afford to lose.
          {extraRisk && <> {extraRisk}</>}
        </p>
        <a href="https://solborn.xyz" className="text-[#555555]">Launch your own coin with SolBorn</a>
      </footer>
    </KitShell>
  )
}
