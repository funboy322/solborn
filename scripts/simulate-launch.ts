/**
 * Simulates a pump.fun deploy with the SolBorn fee on mainnet. Sends nothing.
 *
 *   npx tsx scripts/simulate-launch.ts <payerWallet> [devBuySol]
 *
 * payerWallet must hold enough SOL for the fee, the pump.fun create cost and
 * the dev-buy, or the simulation reports insufficient funds. Uses
 * NEXT_PUBLIC_HELIUS_RPC_MAINNET when set, else the public mainnet RPC.
 */

import { Connection, Keypair, PublicKey, clusterApiUrl } from '@solana/web3.js'
import { MAX_TX_BYTES, buildLaunchTransaction } from '../src/lib/pump/build-launch'
import { launchFeeLamports } from '../src/lib/launch-fee'

async function main() {
  const [payerArg, devBuyArg] = process.argv.slice(2)
  if (!payerArg) {
    console.error('usage: npx tsx scripts/simulate-launch.ts <payerWallet> [devBuySol]')
    process.exit(2)
  }
  const user = new PublicKey(payerArg)
  const devBuySol = devBuyArg ? Number(devBuyArg) : 0
  const rpc = process.env.NEXT_PUBLIC_HELIUS_RPC_MAINNET || clusterApiUrl('mainnet-beta')
  const connection = new Connection(rpc, 'confirmed')

  const built = await buildLaunchTransaction({
    connection,
    mint: Keypair.generate().publicKey,
    user,
    name: 'Simulation Coin',
    symbol: 'SIMTEST',
    uri: 'https://solborn.xyz/api/pump/metadata/simtest',
    devBuySol,
    // Any valid address works for a simulation; the fee goes nowhere real.
    fee: { treasury: Keypair.generate().publicKey, lamports: launchFeeLamports(false) },
  })

  const size = built.tx.serialize().length
  console.log(`size: ${size} / ${MAX_TX_BYTES} bytes`)

  const sim = await connection.simulateTransaction(built.tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
  })
  console.log('err:', JSON.stringify(sim.value.err))
  for (const line of sim.value.logs ?? []) console.log(line)
  process.exit(sim.value.err ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
