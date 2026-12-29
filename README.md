<div align="center">

<img src="marketing/x/header.png" alt="SolBorn: memecoins that hatch" width="760" />

**Memecoin launch kit on Solana, where every coin hatches a pixel pet.**
Type an idea in one line. Get a name, ticker, lore, a picture, a coin page and a launch
thread, then deploy the coin on pump.fun from the same screen.

[solborn.xyz](https://solborn.xyz) · [Discover](https://solborn.xyz/discover) · [Village](https://solborn.xyz/village) · [Race](https://solborn.xyz/race) · [Run](https://solborn.xyz/run) · [Hats](https://solborn.xyz/hats) · [$SBORN](https://sborn.solborn.xyz) · [X](https://x.com/solborn_xyz)

**Open beta: launches are free.**

</div>

## How it works

1. **Write one line** on the home page. Generating is free and needs no wallet.
2. **Edit the kit.** Name, ticker, tagline, lore, landing text, FAQ and a 7-post thread. Every
   field is editable and each block can be regenerated on its own. Drafts stay in your browser.
3. **Pick a picture.** Workers AI draws one in pixel art for the coin, or you upload your own. Uploads are
   cropped to a square in the browser and checked by a vision model before they are kept.
4. **Launch.** Connect any Solana wallet (or sign in with email through Privy) and press one
   button. It claims `yourticker.solborn.xyz` with a message signature, then one mainnet
   transaction creates the coin on pump.fun, with an optional dev-buy. Your wallet shows
   everything before you sign. You can also save the page first and launch later.
5. **Share.** The page shows the contract address, a Buy button and live numbers; copy the
   thread to X.

Already have a coin on pump.fun? [Bring it](https://solborn.xyz/bring): it gets a page, a pet and
a house in the village.

## The pet

Every coin page has a pixel pet drawn from the coin's own numbers, read from Solana:

- an **egg** before launch; it **hatches** when trading starts;
- it **grows** with the bonding curve (25%, 50%, 75%) and gets a **crown** on PumpSwap;
- it is **happy** right after a trade, **hungry** when trading goes quiet and **asleep** after a
  day with none; one trade wakes it up.

Anyone can pet it, no wallet needed. **Most loved today** on Discover ranks coins by how many
different people petted them today: one person counts once per coin per day, stored as a salted
hash, never as an IP. During beta the first 50 coins launched get a **blue pet** that stays blue.

## NFTs on Metaplex Core

Two [Metaplex Core](https://www.metaplex.com/docs/smart-contracts/core) collections are live on mainnet.

**[Coin pets](https://core.metaplex.com/explorer/collection/ASPfrs8hBmWCz9zHHSMVbUPCRGQc2hyrvqvNpAn478K9).**
Whoever made a coin can mint its pet, one per coin. The NFT's link leads to metadata built from
the coin's current state on Solana, so the picture grows with the bonding curve and gets its crown
when the coin graduates, without an update transaction. If Solana can't be read, it shows the last
stage seen. The first one is
[$SBORN's pet](https://core.metaplex.com/explorer/AhNZXxZ2mj1KWfCgTNR5vHK3vtCjMUdy4fvtcLPRaKtZ).

**[OG hats](https://core.metaplex.com/explorer/collection/D6hdEG2yjmMif1o3tRZZWgzBTRpaonGsW9ernkajvQLU).**
Ten numbered characters for the first ten players who finish a village request and sign in with a
wallet. One per wallet, minted as numbered editions. See them on [/hats](https://solborn.xyz/hats).

How minting works (`src/lib/core-nft.ts`):

- **One possible address each.** Every collection, hat and pet address is derived from one server
  secret, so the chain itself refuses a second mint of the same thing.
- **The holder signs first and pays.** The server adds its signatures only to the transaction it
  built. SolBorn takes no fee; the network and Metaplex cost about 0.0025 SOL.
- **They stay put.** Each NFT is frozen in the wallet that minted it and can't be sold or sent.
- **No SDK in the Worker.** The Core instructions are encoded by hand to keep the bundle small.
  Tests compare them with bytes made by the official `mpl-core` library.

The pictures and metadata are served from solborn.xyz, so they depend on the site staying online.

## The village

[A pixel village](https://solborn.xyz/village) where every coin has a house. Walk around with your
own pet, do the requests of the day, earn acorns for hats, leave flowers at a house, wave at other
players' pets and read a daily paper made from what really happened. Creators decorate their
coin's house.

## Run the chart

[A one-button runner](https://solborn.xyz/run) on a coin's real price chart, with a bear behind
you. When a coin has too few trades, the hills are made up and the game says so.

## The race

[Who goes further?](https://solborn.xyz/race) Two coins trading on pump.fun right now; call the
one that sells more of its curve in 24 hours. Points only, no money, no wallet. Each player gets
their own pet that hatches with the first call and grows with races won. A cron job on the
Worker builds new rounds and settles finished races every five minutes.

## Pricing

- **Free during beta.** You pay only pump.fun's own create cost (about 0.02 SOL) and any dev-buy.
- **After beta: 0.05 SOL per deploy**, and **$SBORN holders pay half** when the wallet holds at
  least 1,000,000 $SBORN (no lock; the balance is read at deploy time).

One flag switches between the two: `BETA_FREE_LAUNCHES` in `src/lib/launch-fee.ts`. The server
decides the fee and builds the transaction, so the browser cannot change it.

$SBORN, the house coin, has its own page at [sborn.solborn.xyz](https://sborn.solborn.xyz):
[`3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump`](https://pump.fun/coin/3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump)

## Safety built in

- **Your wallet signs first.** The server builds the launch, test-runs it and hands it over unsigned.
  After you sign, it checks the transaction still does the same thing, adds the coin's mint
  signature once and throws the mint key away. An unused key is gone in 3 minutes.
- **One launch per page.** A per-page lock and a pending-deploy record stop a second launch while the
  first one can still land. A landed coin is recorded from the chain, not from the browser.
- **Wallet signatures for changes.** Claiming and updating a page need a signature from the owning
  wallet.
- **Honest pages.** Market cap, curve progress and the creator's share are read from Solana, never
  typed in. The contract address is validated, the Buy link is built from it, and the risk notice
  cannot be replaced by the page owner.
- **Checked content.** Race coin names and picture prompts go through Llama Guard; uploaded pictures go
  through a vision model, and every coin page has a Report link.

Memecoins are extremely high risk and most go to zero. Nothing here is financial advice.

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in GROQ_API_KEY and the Upstash Redis pair at least
npm run dev                  # http://localhost:3000
npm test
```

Coin pages are served at `/p/<slug>` in development and at `<slug>.solborn.xyz` in production.
Coin pictures need the Workers AI and KV bindings, so try them with `npm run preview`.
NFT minting stays off until `OG_NFT_SECRET` is set; `scripts/og-nft-setup.ts` makes the key and the
collections.

## Deploy (Cloudflare Workers)

SolBorn runs as a Cloudflare Worker through [OpenNext](https://opennext.js.org/cloudflare).

```bash
npm run preview                 # build the Worker and serve it locally on :8787
npx wrangler login
bash scripts/cf-secrets.sh      # server secrets from .env.local (+ treasury wallet)
bash scripts/cf-deploy.sh       # build without .env.local, then deploy
```

`wrangler.jsonc` declares the bindings: Workers AI (`AI`), a KV namespace for coin pictures
(`COIN_IMAGES`) and a cron trigger every five minutes for the race. `custom-worker.ts` wraps the
OpenNext handler and adds the scheduled handler.

The Worker is about 3.2 MB gzipped, over the Free plan's 3 MB limit, so it needs Workers Paid.
Before the first deploy: add `solborn.xyz` to Cloudflare, create proxied DNS records for `@`,
`www` and `*`, and enable the `routes` block in `wrangler.jsonc`. Deploy without `.env.local` in
the folder (see `.env.example`).

## Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Groq through the AI SDK · Workers AI
(Flux, Llama Guard, Llama 4 Scout) · Cloudflare KV · Upstash Redis · Solana web3.js · pump.fun
SDK · Metaplex Core · Helius · Solana wallet adapter and Privy · Cloudflare Workers (OpenNext).

## Repo layout

```
src/app/                 pages: home, /kit/[id], /p/[subdomain], /discover, /bring, /pet, /village,
                         /race, /run, /hats, /about, /privacy
src/app/api/kit          kit generation, coin pictures (drawn and uploaded)
src/app/api/subdomain    claim and sync a coin page (wallet-signed)
src/app/api/pump         build the deploy transaction, coin metadata and image
src/app/api/race         race rounds, calls and the cron tick
src/app/api/pet          petting a coin's pet, minting it as an NFT
src/app/api/nft          metadata and pictures behind the pet NFTs
src/app/api/village      the village: requests, houses, guests, OG hats
src/components/kit       launch kit UI, deploy dialog
src/components/pet       pixel pet screen and controls
src/components/race      the race game
src/lib/core-nft.ts      Metaplex Core instructions, keys and co-signing
src/lib/pet              sprite, moods, growth, pet counters, pet NFTs
src/lib/village          the village, acorns, OG hats and their NFTs
src/lib/                 kit model, Redis, fee, $SBORN, race, signing, pump helpers
scripts/                 deploy, icons, X images
tests/                   node:test suites (npm test)
```

## History

SolBorn started as an AI co-founder for Solana startups (Colosseum Frontier hackathon), then
became an AI memecoin launchpad, and in December 2026 was rebuilt as this launch kit. The old
agent, its NFT passports, staking and arena are gone; their code is in the git history. The NFTs
above are new and share nothing with them.
