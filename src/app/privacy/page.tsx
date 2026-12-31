import type { Metadata } from 'next'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'What SolBorn keeps in your browser, what it sends and stores, and what is public on Solana.',
  alternates: { canonical: '/privacy' },
  robots: { index: true, follow: true },
}

const LAST_UPDATED = '2026-12-29'

const linkClass = 'font-bold text-ink underline underline-offset-2'

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className={linkClass} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

export default function PrivacyPage() {
  return (
    <KitShell>
      <SiteHeader />
      <main className="max-w-[760px] pb-24 pt-10">
        <p className="m-0 text-[13px] text-muted">(Privacy)</p>
        <h1 className="m-0 mt-2 text-[clamp(40px,7vw,72px)] font-black leading-[0.95] tracking-[-0.03em]">
          Privacy policy
        </h1>
        <p className="m-0 mt-4 text-[13px] text-muted">Last updated: {LAST_UPDATED}</p>

        <div className="mt-12 space-y-10 text-[16px] leading-relaxed text-soft">
          <Section title="Short version">
            <p className="m-0">
              Your drafts stay in your browser. What you publish (a coin page) is public, and so is
              everything on Solana. We do not sell data, and we add no analytics or advertising
              scripts of our own.
            </p>
          </Section>

          <Section title="What stays in your browser">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>
                Your launch kits (the idea, name, ticker, lore, landing text and thread), in your
                browser&apos;s local storage. Nothing is published until you claim a page. Clearing
                site data for solborn.xyz deletes the local copy, not a claimed page.
              </li>
              <li>Which wallet app you chose, so it can reconnect.</li>
              <li>Whether you picked the light or the dark theme, in a cookie shared by our coin pages.</li>
              <li>
                If you sign in with Privy, Privy&apos;s own session and identifiers. Privy&apos;s
                code loads on our pages even if you do not sign in.
              </li>
            </ul>
          </Section>

          <Section title="What we send and store">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>
                <strong>Your idea and brief</strong> go to <Ext href="https://groq.com">Groq</Ext>{' '}
                to write or rewrite the kit. We do not keep a copy of the request.
              </li>
              <li>
                <strong>Your IP address</strong> is used as a counter key to allow 10 generations
                an hour. The counter is stored in{' '}
                <Ext href="https://upstash.com">Upstash Redis</Ext> and deleted within an hour of your
                last generation.
              </li>
              <li>
                <strong>A claimed page</strong> is stored in Upstash Redis so it can be shown at
                yourticker.solborn.xyz and listed on Discover. Claiming publishes the whole kit,
                including the launch thread and notes the page does not show, with your wallet
                address as owner and whether that wallet held $SBORN when you last published.
                Anyone who knows your wallet address can list your pages and read these, which is
                also how you see your kits on another device.
              </li>
              <li>
                <strong>Walking in the village</strong> shows your pet to other visitors for a day: its
                made-up name, its look and the last house it stopped at. No wallet or address is
                shown. To count people and not clicks, we keep a scrambled form of your IP address
                for two days.
              </li>
              <li>
                <strong>The run of the day and the weekly bear</strong> show your pet&apos;s made-up name, its
                look and its score to everyone. We keep a run&apos;s button presses and a scrambled form of
                your IP address for two days, the day&apos;s board for eight and the bear&apos;s list for 40.
              </li>
              <li>
                <strong>A dev check-in</strong> puts your note and its time on the coin&apos;s check page for
                everyone. The page keeps the last ten notes. To limit how many coins one visitor can check, we
                count by IP address and delete the counter within an hour.
              </li>
              <li>
                <strong>A holder&apos;s opinion</strong> on a coin&apos;s check page is shown to everyone with a
                short form of your wallet address, how much of the coin that wallet held and holds, and when
                it first got it. We keep it with the full address until you remove it, which you can do on
                the same page.
              </li>
              <li>
                <strong>An OG hat</strong> ties its number to your wallet address for good. We also
                keep a scrambled form of your IP address with it, so one person can&apos;t take
                several. If you put the hat in your wallet as an NFT, its number and your wallet address
                are public on Solana for good.
              </li>
              <li>
                <strong>When you start a deploy</strong> we keep the new coin&apos;s address and
                your wallet address for 7 days, so the same page cannot be launched twice.
              </li>
              <li>
                <strong>Your wallet address and signed transactions</strong> reach Solana mainnet
                through <Ext href="https://www.helius.dev">Helius</Ext> RPC, which also sees your IP
                address. We read your $SBORN balance to apply the holder price.
              </li>
              <li>
                <strong>Your sign-in account</strong>, if you sign in with email, Google, X or
                Apple, goes to <Ext href="https://www.privy.io/privacy-policy">Privy</Ext>, which
                creates a Solana wallet for you and may collect usage data.
              </li>
            </ul>
          </Section>

          <Section title="Who else sees what">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>
                <strong>Cloudflare</strong> hosts the site and keeps server logs, which can include
                your IP address, browser, the address requested (including a wallet address) and
                error messages.
              </li>
              <li>
                <strong>Your wallet</strong> (Phantom, Solflare, Privy or another) sees your address
                and the transactions you sign, as with any Solana app.
              </li>
              <li>
                <strong>pump.fun</strong> shows your coin and reads its name, description, image and
                links from solborn.xyz.
              </li>
              <li>
                <strong>GeckoTerminal</strong> sees your IP address and which coin you picked when the chart
                run reads its prices from your browser.
              </li>
              <li>
                <strong>DexScreener</strong> draws the $SBORN chart on the home page. When you scroll to it, it
                sees your IP address and may set its own cookies. When you check a coin&apos;s dev, your
                browser asks it for the day&apos;s trades, so it sees your IP address and which coin.
              </li>
              <li>
                <strong>Groq, Upstash and Helius</strong> see the data described above for their
                part of the work.
              </li>
            </ul>
          </Section>

          <Section title="What we never do">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>Sell or rent your data.</li>
              <li>Run advertising trackers, pixels or fingerprinting scripts.</li>
              <li>Hold your keys. Your wallet or Privy keeps them, not SolBorn.</li>
            </ul>
          </Section>

          <Section title="What is public for good">
            <p className="m-0">
              A coin you deploy is created on Solana mainnet. The creator wallet, the transaction
              and the SolBorn fee transfer are public on the chain and cannot be deleted by anyone,
              including us. A claimed page is public while it is stored.
            </p>
          </Section>

          <Section title="Your choices">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>Delete drafts by clearing site data for solborn.xyz in your browser.</li>
              <li>Disconnect your wallet at any time.</li>
              <li>
                Ask us to remove a claimed page by writing to us (below). The coin stays on Solana.
                If you have deployed it, pump.fun and wallets read its name, description and image
                from that page, so removing it can blank them there.
              </li>
              <li>To delete your Privy sign-in account, write to us.</li>
            </ul>
          </Section>

          <Section title="Age">
            <p className="m-0">SolBorn is not for anyone under 18.</p>
          </Section>

          <Section title="Changes">
            <p className="m-0">
              When this policy changes, the date above changes. Earlier versions are in the{' '}
              <Ext href="https://github.com/funboy322/solborn">GitHub history</Ext>.
            </p>
          </Section>

          <Section title="Contact">
            <p className="m-0">
              Write to <Ext href="https://x.com/solborn_xyz">@solborn_xyz</Ext> or the founder,{' '}
              <Ext href="https://x.com/ungspirit">@ungspirit</Ext>, on X.
            </p>
          </Section>
        </div>
      </main>
      <SiteFooter />
    </KitShell>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="m-0 mb-3 text-[22px] font-extrabold tracking-[-0.01em] text-ink">{title}</h2>
      {children}
    </section>
  )
}
