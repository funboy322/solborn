/**
 * Draws the share cards in public/og with the site's own pets.
 *   npx tsx scripts/share-cards.mjs <village-still.png> [card]   one card, or all of them
 * Needs Google Chrome and playwright-core (PLAYWRIGHT = path to its folder).
 * X keeps a card for days: give a changed picture a new file name in src/lib/share.ts.
 */
import { readFileSync } from 'node:fs'
import sprite from '../src/lib/pet/sprite'

const { petSvg } = sprite
const { chromium } = await import(`${process.env.PLAYWRIGHT}/index.mjs`)
const pet = (stage, variant, px) =>
  petSvg({ stage, mood: stage ? 'happy' : 'calm', variant, frame: 0 }, px)
const village = `data:image/png;base64,${readFileSync(process.argv[2]).toString('base64')}`

const hat = (n) =>
  `<img src="data:image/png;base64,${readFileSync(new URL(`../public/nft/og/${n}.png`, import.meta.url)).toString('base64')}" style="width:240px;height:240px;display:block;image-rendering:pixelated">`

const top = (right) => `<header><b>SOLBORN</b><span>${right}</span></header>`
const cards = {
  home: `<style>body{background:#6B2FD9;color:#fff}header span{color:#fff}</style>${top('Solana · pump.fun')}<h1 style="font-size:132px">Launch a coin.<br>It gets a pet.</h1>
    <div class="row" style="left:0;right:0;bottom:0;padding:16px 64px 20px;background:#fff">${[0, 1, 2, 3, 4, 5].map((s) => pet(s, 7, 9)).join('')}</div>`,
  bring: `<style>body{background:#6B2FD9;color:#fff}header span{color:#fff}</style>${top('Already on pump.fun?')}
    <h1 style="font-size:168px;position:absolute;left:56px;bottom:48px">Bring<br>your<br>coin</h1>
    <div class="box" style="right:64px;bottom:64px">${pet(3, 7, 16)}</div>`,
  village: `<img src="${village}" style="position:absolute;left:0;top:-104px;width:1280px;image-rendering:pixelated">
    <div class="tag"><h1 style="font-size:84px">The coin village</h1></div>`,
  run: `${top('A coin’s real price chart')}<h1 style="font-size:150px">Run the<br>chart</h1>
    <div style="position:absolute;left:0;right:0;bottom:0;height:250px;display:flex;align-items:flex-end">${[90, 90, 128, 176, 150, 96, 0, 120, 168, 214, 250, 232].map((h, i) => `<div style="flex:1;height:${h}px;background:${[0, 2, 3, 7, 8, 9, 10].includes(i) ? '#6B2FD9' : '#0A0A0A'}"></div>`).join('')}</div>
    <div style="position:absolute;left:966px;bottom:236px;display:flex">${pet(2, 3, 7)}</div>`,
  race: `${top('Two coins, 24 hours')}<h1 style="font-size:150px">Who goes<br>further?</h1>
    <div style="position:absolute;right:64px;bottom:0;display:flex">${pet(3, 5, 12)}${pet(3, 10, 12)}</div>
    <p style="position:absolute;left:64px;bottom:56px">Points only. No wallet.</p>`,
  hats: `${top('The first ten players')}<h1 style="font-size:150px">Ten hats.<br>No more.</h1>
    <div style="position:absolute;left:0;bottom:0;display:flex">${[2, 4, 5, 8, 10].map(hat).join('')}</div>`,
  pet: `${top('No wallet needed')}<h1 style="font-size:136px">Feed it.<br>Play.<br>Bedtime.</h1>
    <div style="position:absolute;right:40px;bottom:20px">${pet(4, 3, 22)}</div>`,
  discover: `${top('Solana · pump.fun')}<h1 style="font-size:150px">Meet the<br>coins</h1>
    <div class="row">${[1, 2, 3, 4, 3, 2].map((s, i) => pet(s, [2, 7, 5, 9, 4, 11][i], 9)).join('')}</div>`,
}
const css = `@import url('https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500;800;900&display=block');
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;padding:48px 64px;overflow:hidden;position:relative;background:#fff;color:#0A0A0A;font-family:'Inter Tight'}
header{display:flex;justify-content:space-between;font-size:30px;margin-bottom:38px}header b{font-weight:900}header span,p{color:#555;font-weight:500;font-size:30px;margin:0}
h1{margin:0;font-weight:900;text-transform:uppercase;line-height:.88;letter-spacing:-.05em;word-spacing:.08em}
.row{position:absolute;left:64px;right:64px;bottom:20px;display:flex;justify-content:space-between}.row svg{margin:0 -20px}
.box{position:absolute;background:#fff;padding:24px;display:flex}.tag{position:absolute;left:0;bottom:0;background:#fff;padding:30px 44px 34px 64px}`

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
for (const [name, html] of Object.entries(cards)) {
  if (process.argv[3] && process.argv[3] !== name) continue
  await page.setContent(`<style>${css}</style>${html}`, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({ path: `public/og/${name}-2.png` })
}
await browser.close()
