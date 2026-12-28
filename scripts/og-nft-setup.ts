/**
 * Set up the OG hat NFTs, once per network.
 *
 *   npx tsx scripts/og-nft-setup.ts new                 make .og-nft-secret and show the address to fund
 *   npx tsx scripts/og-nft-setup.ts create <rpc url>    make the collection; that address pays
 *
 * The secret is never printed. It goes to the Worker with
 *   npx wrangler secret put OG_NFT_SECRET < .og-nft-secret
 * Keep a copy: without it no more hats can be minted.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { Connection, Keypair, LAMPORTS_PER_SOL, Transaction, sendAndConfirmTransaction } from '@solana/web3.js'
import { createCollectionIx, ogKeys } from '../src/lib/village/og-nft'

const FILE = process.env.OG_NFT_FILE ?? '.og-nft-secret'
const [action, rpc] = process.argv.slice(2)

async function main() {
  if (action === 'new') {
    if (existsSync(FILE)) throw new Error(`${FILE} is already there. The hats' addresses come from it, so it is not replaced.`)
    writeFileSync(FILE, Buffer.from(Keypair.generate().secretKey).toString('base64'), { mode: 0o600, flag: 'wx' })
  } else if (action !== 'create' || !rpc) {
    throw new Error('Use: new, or create <rpc url>')
  }

  const keys = await ogKeys(readFileSync(FILE, 'utf8').trim())
  if (!keys) throw new Error(`${FILE} is not a secret key`)
  console.log('Pays and signs:', keys.authority.publicKey.toBase58())
  console.log('Collection:    ', keys.collection.publicKey.toBase58())

  if (action === 'create') {
    const connection = new Connection(rpc, 'confirmed')
    if (await connection.getAccountInfo(keys.collection.publicKey)) {
      console.log('The collection is already there. Nothing to do.')
    } else {
      console.log('Balance:       ', (await connection.getBalance(keys.authority.publicKey)) / LAMPORTS_PER_SOL, 'SOL')
      const tx = new Transaction().add(createCollectionIx(keys, keys.authority.publicKey))
      console.log('Made:          ', await sendAndConfirmTransaction(connection, tx, [keys.authority, keys.collection]))
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
