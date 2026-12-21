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

const LAST_UPDATED = '2026-12-22'

const linkClass = 'font-bold text-[#0A0A0A] underline underline-offset-2'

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
        <p className="m-0 text-[13px] text-[#8C8C8C]">(Privacy)</p>
        <h1 className="m-0 mt-2 text-[clamp(40px,7vw,72px)] font-black leading-[0.95] tracking-[-0.03em]">
          Privacy policy
        </h1>
        <p className="m-0 mt-4 text-[13px] text-[#555555]">Last updated: {LAST_UPDATED}</p>

        <div className="mt-12 space-y-10 text-[16px] leading-relaxed text-[#3A3A3A]">
          <Section title="Short version">
            <p className="m-0">
              Your drafts stay in your browser. What you publish (a coin page) is public, and so is
              everything on Solana. We do not sell data, run ads or use tracking scripts.
            </p>
          </Section>

          <Section title="What stays in your browser">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>
                Your launch kits (the idea, name, ticker, lore, landing text and thread) until you
                claim a page for one. They are kept in your browser&apos;s local storage. Clearing
                site data for solborn.xyz deletes them.
              </li>
              <li>Which wallet you connected last, so it can reconnect.</li>
            </ul>
          </Section>

          <Section title="What we send and store">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>
                <strong>Your idea and brief</strong> go to <Ext href="https://groq.com">Groq</Ext>{' '}
                to write the kit. We do not keep a copy of the request.
              </li>
              <li>
                <strong>Your IP address</strong> is used as a counter key to allow 10 generations
                an hour. The counter is stored in{' '}
                <Ext href="https://upstash.com">Upstash Redis</Ext> and deleted after an hour.
              </li>
              <li>
                <strong>A claimed page</strong> (the kit&apos;s public text, its address and your
                wallet address as owner) is stored in Upstash Redis so it can be shown at
                yourticker.solborn.xyz and listed on Discover. Your wallet address is also stored
                with the list of pages it owns, so you see your kits on another device.
              </li>
              <li>
                <strong>Your wallet address and signed transactions</strong> reach Solana mainnet
                through <Ext href="https://www.helius.dev">Helius</Ext> RPC. We read your $SBORN
                balance to apply the holder price.
              </li>
              <li>
                <strong>Your email</strong>, if you sign in with email, goes to{' '}
                <Ext href="https://www.privy.io/privacy-policy">Privy</Ext>, which creates a
                Solana wallet for you.
              </li>
            </ul>
          </Section>

          <Section title="Who else sees what">
            <ul className="m-0 list-disc space-y-2 pl-5">
              <li>
                <strong>Cloudflare</strong> hosts the site and sees standard request data (IP
                address, browser, time). We run no analytics.
              </li>
              <li>
                <strong>Phantom</strong> or <strong>Privy</strong> see your address and the
                transactions you sign, as with any Solana app.
              </li>
              <li>
                <strong>pump.fun</strong> shows your coin and reads its name, image and links from
                solborn.xyz.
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
              <li>Hold your keys. Phantom and Privy keep them, not SolBorn.</li>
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
                Ask us to remove a claimed page from SolBorn by writing to us (below). This does not
                affect the coin on Solana or pump.fun.
              </li>
              <li>For a Privy account, use Privy&apos;s own settings to delete it.</li>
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
      <h2 className="m-0 mb-3 text-[22px] font-extrabold tracking-[-0.01em] text-[#0A0A0A]">{title}</h2>
      {children}
    </section>
  )
}
