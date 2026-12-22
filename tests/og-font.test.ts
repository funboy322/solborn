import test from 'node:test'
import assert from 'node:assert/strict'
import { fontUrlFromCss } from '@/lib/og-font'

test('reads the TTF url from a Google Fonts css2 response', () => {
  const css = `@font-face {
  font-family: 'Inter Tight';
  font-style: normal;
  font-weight: 900;
  src: url(https://fonts.gstatic.com/l/font?kit=abc&skey=def&v=v7) format('truetype');
}`
  assert.equal(fontUrlFromCss(css), 'https://fonts.gstatic.com/l/font?kit=abc&skey=def&v=v7')
})

test('ignores woff2-only responses and garbage', () => {
  assert.equal(fontUrlFromCss("src: url(https://x/y.woff2) format('woff2');"), null)
  assert.equal(fontUrlFromCss(''), null)
})
