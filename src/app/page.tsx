import Link from 'next/link'
import { KitShell } from '@/components/kit/KitShell'
import { SiteHeader } from '@/components/kit/SiteHeader'
import { SiteFooter } from '@/components/kit/SiteFooter'
import { PetGrowth } from '@/components/kit/PetGrowth'
import { SbornChart } from '@/components/kit/SbornChart'
import { IdeaForm } from '@/components/kit/IdeaForm'
import { MyKits } from '@/components/kit/MyKits'
import { BETA_FREE_LAUNCHES, LAUNCH_FEE_SOL, launchFeeSol } from '@/lib/launch-fee'
import { BETA_PET_SLOTS } from '@/lib/pet/beta'
import { SBORN_HOLDER_MIN_TOKENS, SBORN_TOKEN_ADDRESS } from '@/lib/sborn'
import { outlineButton } from '@/components/kit/styles'

const WHAT_YOU_GET = [
  {
    title: 'Name & $TICKER',
    body: 'Your page address is checked against coins already launched on SolBorn, so it is yours alone.',
  },
  { title: 'Lore', body: 'Three short paragraphs of backstory your community can repeat.' },
  { title: 'ticker.solborn.xyz', body: 'A one-page site with lore, how to buy, FAQ and the contract address.' },
  { title: 'Launch thread', body: 'Seven posts for X, ready to copy.' },
  { title: 'One-click deploy', body: 'Signed in your own wallet. The mint key is used once and thrown away.' },
]

export default function HomePage() {
  return (
    <KitShell>
      <SiteHeader />

      <section id="kit" className="pb-[clamp(56px,7vw,96px)] pt-[clamp(28px,3vw,40px)]">
        <h1 className="text-[clamp(40px,13.4vw,108px)] font-black uppercase leading-[0.9] tracking-[-0.05em] [word-spacing:0.06em]">
          Type an idea.
          <br />
          Get a coin.
        </h1>
        <p className="mb-[clamp(24px,2.4vw,32px)] mt-4 max-w-[640px] text-[clamp(16px,1.5vw,20px)] leading-snug text-[#3A3A3A]">
          SolBorn writes the name and the story, draws the picture and builds the coin&apos;s page. Like it?
          Launch it on pump.fun from your own wallet.
        </p>
        <div className="flex flex-wrap items-stretch gap-x-10 gap-y-8">
          <IdeaForm />
          <PetGrowth />
        </div>
      </section>

      <section className="-mt-[clamp(32px,4vw,64px)] mb-[clamp(40px,5vw,72px)] flex flex-wrap gap-x-8 gap-y-2 border-t border-[#DADADA] pt-5 text-sm leading-snug text-[#3A3A3A]">
        <span className="text-[#555555]">(Before you launch)</span>
        <span>
          Already on pump.fun?{' '}
          <Link href="/bring" className="font-medium underline underline-offset-4">
            Bring your coin
          </Link>
        </span>
        <span>You sign in your own wallet. We never see your keys.</span>
        <span>The coin&apos;s mint key is used for one transaction and thrown away.</span>
      </section>

      <MyKits />

      <section id="how" className="border-t-[1.5px] border-[#0A0A0A] pb-[72px] pt-10">
        <div className="mb-6 flex flex-wrap justify-between gap-x-8 gap-y-3">
          <h2 className="text-sm font-medium text-[#555555]">(What you get)</h2>
          <p className="m-0 max-w-[360px] text-sm leading-snug">Everything is editable before anything goes on-chain.</p>
        </div>
        <ul className="flex flex-col">
          {WHAT_YOU_GET.map((row) => (
            <li
              key={row.title}
              className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[#DADADA] py-[22px]"
            >
              <h3 className="text-[clamp(28px,3.6vw,48px)] font-extrabold tracking-[-0.03em]">{row.title}</h3>
              <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">{row.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="fee" className="flex flex-wrap items-end justify-between gap-x-16 gap-y-8 pb-[88px]">
        <div className="min-w-0 flex-[1_1_520px]">
          <h2 className="mb-5 text-sm font-medium text-[#555555]">(Fee)</h2>
          <p className="m-0 text-[clamp(44px,7vw,104px)] font-black leading-[0.95] tracking-[-0.045em]">
            {BETA_FREE_LAUNCHES ? 0 : LAUNCH_FEE_SOL} SOL
            <br />
            <span className="text-[#8C8C8C]">{BETA_FREE_LAUNCHES ? 'during beta.' : 'per launch.'}</span>
          </p>
        </div>
        {BETA_FREE_LAUNCHES ? (
          <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">
            SolBorn takes nothing while we&apos;re in beta. You pay only pump.fun&apos;s own cost of about
            0.02 SOL and any dev-buy. The first {BETA_PET_SLOTS} coins launched get a blue pet that stays blue.
            After beta a launch costs {LAUNCH_FEE_SOL} SOL, or {launchFeeSol(true)} SOL for wallets holding{' '}
            {SBORN_HOLDER_MIN_TOKENS.toLocaleString('en-US')} $SBORN or more.
          </p>
        ) : (
        <p className="m-0 flex-[0_1_380px] text-base leading-normal text-[#3A3A3A]">
          Generating and editing are free. The fee is one line inside your deploy transaction, so your
          wallet shows it before you sign. Wallets holding {SBORN_HOLDER_MIN_TOKENS.toLocaleString('en-US')}{' '}
          $SBORN or more pay {launchFeeSol(true)} SOL. pump.fun&apos;s own cost of about 0.02 SOL and any
          dev-buy come on top. No subscription.
        </p>
        )}
      </section>

      <section
        id="sborn"
        className="flex flex-wrap items-end justify-between gap-x-16 gap-y-8 border-t-[1.5px] border-[#0A0A0A] pb-[88px] pt-10"
      >
        <div className="min-w-0 flex-[1_1_520px]">
          <h2 className="mb-5 text-sm font-medium text-[#555555]">(Our coin)</h2>
          <p className="m-0 text-[clamp(44px,7vw,104px)] font-black leading-[0.95] tracking-[-0.045em]">
            $SBORN
            <br />
            <span className="text-[#8C8C8C]">has a pet too.</span>
          </p>
        </div>
        <div className="flex flex-[0_1_380px] flex-col items-start gap-5">
          <p className="m-0 text-base leading-normal text-[#3A3A3A]">
            SolBorn&apos;s own coin gets the same page every launch gets: live numbers from its curve, lore,
            and a pet that grows with it. It&apos;s also the easiest way to see what you&apos;re about to make.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="https://sborn.solborn.xyz" className={outlineButton}>
              Open sborn.solborn.xyz
            </a>
            <a
              href={`https://dexscreener.com/solana/${SBORN_TOKEN_ADDRESS}`}
              target="_blank"
              rel="noopener"
              className={outlineButton}
            >
              Chart on DexScreener
            </a>
          </div>
          <Link href="/about#sborn" className="font-medium underline underline-offset-4">
            What it does and doesn&apos;t do
          </Link>
        </div>
        <div className="w-full">
          <SbornChart />
        </div>
      </section>

      <SiteFooter />
    </KitShell>
  )
}
