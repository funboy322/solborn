'use client'

/**
 * Mobile Wallet Adapter: on Android (phones, Saga, Seeker, our dApp Store
 * app) it hands signing to whichever Solana wallet app is installed, through
 * the OS, with no browser extension. registerMwa adds it as a Wallet Standard
 * wallet, so wallet-adapter lists it like any other ("Mobile Wallet Adapter").
 * It only registers where it can work (Android Chrome or our TWA); elsewhere
 * this is a no-op. Runs once per page load.
 */

import {
  createDefaultAuthorizationCache,
  createDefaultChainSelector,
  createDefaultWalletNotFoundHandler,
  registerMwa,
} from '@solana-mobile/wallet-standard-mobile'

let done = false

export function registerMobileWallet() {
  if (done || typeof window === 'undefined') return
  done = true
  try {
    registerMwa({
      appIdentity: {
        name: 'SolBorn',
        uri: window.location.origin,
        icon: '/logo.png',
      },
      authorizationCache: createDefaultAuthorizationCache(),
      chains: ['solana:mainnet'],
      chainSelector: createDefaultChainSelector(),
      onWalletNotFound: createDefaultWalletNotFoundHandler(),
    })
  } catch (e) {
    console.warn('[wallet] mobile wallet adapter not registered', e)
  }
}
