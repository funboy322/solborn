#!/usr/bin/env bash
# Build and deploy the Worker without baking server secrets into it.
#
#   bash scripts/cf-deploy.sh
#
# OpenNext copies .env.local into the Worker code, so this moves it aside for
# the build and puts it back afterwards (also on failure). The browser-side
# NEXT_PUBLIC_* values the build needs are copied into .env.production first.
# Server secrets come from `wrangler secret` (scripts/cf-secrets.sh).
set -euo pipefail
cd "$(dirname "$0")/.."

BACKUP=.env.local.deploy-backup
[ -f .env.local ] || { echo "No .env.local here." >&2; exit 1; }
[ -e "$BACKUP" ] && { echo "$BACKUP exists: a previous run did not finish. Restore it first." >&2; exit 1; }

# Only the public values the browser bundle uses.
grep -E '^(NEXT_PUBLIC_PRIVY_APP_ID|NEXT_PUBLIC_HELIUS_RPC_MAINNET|NEXT_PUBLIC_SITE_URL)=' .env.local > .env.production || true
grep -q '^NEXT_PUBLIC_SITE_URL=' .env.production || echo 'NEXT_PUBLIC_SITE_URL=https://solborn.xyz' >> .env.production
echo "Public build values: $(cut -d= -f1 .env.production | tr '\n' ' ')"

mv .env.local "$BACKUP"
trap 'mv "$BACKUP" .env.local; echo "Restored .env.local"' EXIT

npm run deploy
