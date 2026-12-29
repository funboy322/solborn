/** The two themes: readable, complete, and one choice for every solborn.xyz host. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { THEME_SCRIPT, cookieDomain } from '../src/lib/theme'

const css = readFileSync('src/app/globals.css', 'utf8')
const names = (block: string) => Object.fromEntries([...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
const light = names(css.slice(css.indexOf('@theme'), css.indexOf(':root')))
const dark = names(css.slice(css.indexOf("[data-theme='dark'] {"), css.indexOf('@custom-variant')))
const lum = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('text is readable in both themes', () => {
  assert.deepEqual(Object.keys(dark).sort(), Object.keys(light).sort())
  for (const t of [light, dark]) {
    for (const name of ['ink', 'soft', 'muted', 'danger', 'accent-ink', 'beta'])
      for (const on of ['page', 'wash']) assert.ok(contrast(t[name], t[on]) >= 4.5, `${name} ${t[name]} on ${t[on]}`)
    assert.ok(contrast('#ffffff', t.accent) >= 4.5)
    assert.ok(contrast('#f1eafd', t.accent) >= 4.5)
  }
})

test('pages name their colours instead of writing them in', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx$/.test(f) && !f.includes('api/'))
  for (const f of files)
    assert.doesNotMatch(readFileSync(`src/${f}`, 'utf8'), /(text|border|bg)-\[#(0A0A0A|3A3A3A|555555|DADADA|F2F2F2|6B2FD9|B42318)\]|bg-white(?![\w/])/i, f)
})

test('the choice is shared by solborn.xyz and its coin pages only', () => {
  for (const host of ['solborn.xyz', 'sborn.solborn.xyz']) assert.match(cookieDomain(host), /Domain=\.solborn\.xyz/)
  for (const host of ['localhost', 'notsolborn.xyz', 'solborn.xyz.evil.com']) assert.equal(cookieDomain(host), '')
})

test('before the first paint: the choice wins, then the device', () => {
  const run = (cookie: string, prefersDark: boolean) => {
    const html = { dataset: {} as { theme?: string } }
    new Function('matchMedia', 'document', 'dispatchEvent', 'addEventListener', 'Event', THEME_SCRIPT)(
      () => ({ matches: prefersDark, addEventListener() {} }), { cookie, documentElement: html, querySelectorAll: () => [] }, () => {}, () => {}, class {},
    )
    return html.dataset.theme
  }
  assert.equal(run('', false), 'light')
  assert.equal(run('', true), 'dark')
  assert.equal(run('a=1; sb_theme=light', true), 'light')
  assert.equal(run('sb_theme=dark; b=2', false), 'dark')
  assert.equal(run('sb_theme=purple', false), 'light')
  assert.equal(run('xsb_theme=dark', false), 'light')
})
