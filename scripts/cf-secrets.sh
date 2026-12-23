#!/usr/bin/env bash
# Upload the Worker's server secrets to Cloudflare in one go.
#
#   bash scripts/cf-secrets.sh
#
# Reads GROQ_API_KEY and the Upstash Redis pair from .env.local, asks for the
# treasury wallet (and an optional private Helius URL) when they are missing,
# and sends them with `wrangler secret bulk`. Values are never printed; the
# temporary file is deleted on exit. Run `npx wrangler login` first.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env.local
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE here." >&2; exit 1; }

TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT

ENV_FILE="$ENV_FILE" OUT="$TMP" python3 - <<'PY'
import json, os, re, sys, getpass

def read_env(path):
    vals = {}
    for line in open(path):
        m = re.match(r'^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$', line)
        if not m:
            continue
        v = m.group(2)
        if len(v) >= 2 and v[0] == v[-1] and v[0] in '"\'':
            v = v[1:-1]
        vals[m.group(1)] = v
    return vals

env = read_env(os.environ['ENV_FILE'])
out = {}
for key in ['GROQ_API_KEY', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']:
    if not env.get(key):
        sys.exit(f'{key} is missing from .env.local')
    out[key] = env[key]

treasury = env.get('SOLBORN_TREASURY_ADDRESS') or input('Treasury wallet address (receives the 0.05 SOL fee): ').strip()
if not re.fullmatch(r'[1-9A-HJ-NP-Za-km-z]{32,44}', treasury):
    sys.exit('That does not look like a Solana address.')
out['SOLBORN_TREASURY_ADDRESS'] = treasury

helius = env.get('HELIUS_RPC_URL') or getpass.getpass('Private Helius mainnet URL for the server (Enter to skip): ').strip()
if helius:
    out['HELIUS_RPC_URL'] = helius

json.dump(out, open(os.environ['OUT'], 'w'))
print('Uploading:', ', '.join(out))
PY

npx wrangler secret bulk "$TMP"
