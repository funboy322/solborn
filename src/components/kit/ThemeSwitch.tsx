'use client'

import { useTheme } from '@/lib/hooks/useTheme'
import { setTheme } from '@/lib/theme'

const MOON = ['...###...', '..###....', '.###.....', '.###.....', '.###.....', '.####...#', '..######.', '...####..']
const SUN = ['....#....', '.#.....#.', '...###...', '..#####..', '#.#####.#', '..#####..', '...###...', '.#.....#.', '....#....']

function Pixels({ rows, className }: { rows: string[]; className: string }) {
  return (
    <svg width={18} height={18} viewBox="0 0 9 9" shapeRendering="crispEdges" fill="currentColor" className={className} aria-hidden>
      {rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} /> : null)))}
    </svg>
  )
}

/** Shows where a press takes you: a moon by day, a sun by night. CSS picks the icon, so it is right before React loads. */
export function ThemeSwitch({ className = '' }: { className?: string }) {
  const theme = useTheme()
  return (
    <button
      type="button"
      aria-label="Dark theme"
      aria-pressed={theme === 'dark'}
      title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className={`inline-flex h-11 w-11 flex-none items-center justify-center hover:text-accent-ink ${className}`}
    >
      <Pixels rows={MOON} className="dark:hidden" />
      <Pixels rows={SUN} className="hidden dark:block" />
    </button>
  )
}
