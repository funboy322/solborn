<div align="center">

<img src="public/logo.png" alt="SolBorn" width="96" height="96" />

# SolBorn

**Memecoin launch kit on Solana.**
Describe your meme in one line. Get a name, ticker, lore, a landing page and a launch thread,
then deploy the coin on pump.fun from the same screen.

[solborn.xyz](https://solborn.xyz) · [Discover](https://solborn.xyz/discover) · [X](https://x.com/solborn_xyz)

</div>

## How it works

1. **Write one line** on the home page. Generating is free and needs no wallet.
2. **Edit the kit.** Name, ticker, tagline, lore, landing text, FAQ and a 7-post thread. Every
   field is editable and each block can be regenerated on its own. Drafts stay in your browser.
3. **Claim an address.** Connect Phantom (or sign in with email through Privy) and claim
   `yourticker.solborn.xyz`. Your wallet signs a message; the page goes live, marked
   "Not launched yet".
4. **Deploy.** One mainnet transaction creates the coin on pump.fun, with an optional dev-buy,
   and pays the SolBorn fee as a separate instruction. Your wallet shows everything before you
   sign. If the transaction fails, nothing is charged.
5. **Share.** The page shows the contract address and a Buy button; copy the thread to X.

## Pricing

- **0.05 SOL per deploy.** Generating and editing are free.
- **$SBORN holders pay half** (0.025 SOL) when the wallet holds at least 1,000,000 $SBORN.
  No lock; the balance is read at deploy time.
- pump.fun's own create cost (about 0.02 SOL) and any dev-buy are on top.

The server decides the fee and builds the transaction, so the browser cannot change it.

$SBORN: [`3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump`](https://pump.fun/coin/3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump)

## Safety built in

- **The server creates the mint.** It generates the coin's mint key and signs the transaction with
  it, then throws the key away. The coin can only be created by that one transaction, which
  includes the fee.
- **One launch per page.** A per-page lock and a pending-deploy record stop a second launch while the
  first one can still land. A landed coin is recorded from the chain, not from the browser.
- **Wallet signatures for changes.** Claiming and updating a page need a signature from the owning
  wallet.
- **Honest pages.** The contract address on a coin page is validated. The Buy link is built from
  it, and the risk notice cannot be replaced by the page owner.

Memecoins are extremely high risk and most go to zero. Nothing here is financial advice.

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in GROQ_API_KEY and the Upstash Redis pair at least
npm run dev                  # http://localhost:3000
npm test
```

Coin pages are served at `/p/<slug>` in development and at `<slug>.solborn.xyz` in production.

## Deploy (Cloudflare Workers)

SolBorn runs as a Cloudflare Worker through [OpenNext](https://opennext.js.org/cloudflare).

```bash
npm run preview                 # build the Worker and serve it locally on :8787
npx wrangler login
bash scripts/cf-secrets.sh      # server secrets from .env.local (+ treasury wallet)
bash scripts/cf-deploy.sh       # build without .env.local, then deploy
```

The Worker is about 3.2 MB gzipped, over the Free plan's 3 MB limit, so it needs Workers Paid.

Before the first deploy: add `solborn.xyz` to Cloudflare, create proxied DNS records for `@`,
`www` and `*`, and uncomment the `routes` block in `wrangler.jsonc`. Deploy without `.env.local`
in the folder (see `.env.example`).

## Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Groq through the AI SDK · Upstash Redis ·
Solana web3.js · pump.fun SDK · Phantom and Privy wallets · Cloudflare Workers (OpenNext).

## Repo layout

```
src/app/                 pages: home, /kit/[id], /p/[subdomain], /discover, /privacy
src/app/api/kit          kit generation (rate-limited)
src/app/api/subdomain    claim and sync a coin page (wallet-signed)
src/app/api/pump         build the deploy transaction, coin metadata and image
src/components/kit       launch kit UI, deploy dialog
src/lib/                 kit model, Redis, fee, $SBORN, signing, pump helpers
tests/                   node:test suites (npm test)
```

## History

SolBorn started as an AI co-founder for Solana startups (Colosseum Frontier hackathon), then
became an AI memecoin launchpad, and in December 2026 was rebuilt as this launch kit. The old
agent, NFT passports, staking and arena are gone; their code is in the git history.
