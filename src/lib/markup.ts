/**
 * Coin pages are plain text. React escapes whatever is saved, so a tag in a
 * name can't run, but it has no business on the site either: pages that carry
 * one are refused on the way in and skipped on the way out.
 */

/** An HTML tag, open or closing. "I <3 cats" and "a < b" are fine. */
const TAG = /<\/?[a-z!][^<>]*>/i

/** Is there an HTML tag in any text inside `v`, however deep? */
export function hasMarkup(v: unknown): boolean {
  if (typeof v === 'string') return TAG.test(v)
  if (Array.isArray(v)) return v.some(hasMarkup)
  if (typeof v === 'object' && v !== null) return Object.values(v).some(hasMarkup)
  return false
}
