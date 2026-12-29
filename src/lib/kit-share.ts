/** Words and line breaks for showing a coin to friends before or after it launches. Pure, so they can be tested. */

const IDEA_MAX = 140

/** The post offered with the coin's card: the line that was typed and what came back. Fits X's 280. */
export function sharePost(idea: string, ticker: string, link: string): string {
  const line = idea.trim().replace(/\s+/g, ' ')
  const said = line.length > IDEA_MAX ? `${line.slice(0, IDEA_MAX - 1).trimEnd()}…` : line
  return `i typed "${said}"\n\nand got a whole coin: $${ticker}\n\n${link}`
}

/** Breaks text into at most `max` lines that fit `width`; the last one ends with … when text is left over. */
export function wrapLines(text: string, width: number, max: number, measure: (s: string) => number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (!line || measure(next) <= width) {
      line = next
      continue
    }
    lines.push(line)
    line = word
  }
  if (line) lines.push(line)
  // A single long word can still be too wide: cut it.
  const fit = (s: string, tail = '') => {
    if (measure(s + tail) <= width) return s + tail
    let cut = s
    while (cut && measure(`${cut}…`) > width) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }
  if (lines.length <= max) return lines.map((l) => fit(l))
  return lines.slice(0, max).map((l, i) => fit(l, i === max - 1 ? '…' : ''))
}
