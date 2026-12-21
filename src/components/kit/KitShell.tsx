import { Inter_Tight } from 'next/font/google'

const interTight = Inter_Tight({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800', '900'],
  display: 'swap',
})

/** White page, Inter Tight, centred 1360px column. Every launch kit page sits inside it. */
export function KitShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={`kit ${interTight.className} min-h-screen bg-white text-[#0A0A0A]`}>
      <div className="mx-auto max-w-[1360px] px-5 sm:px-10">{children}</div>
    </div>
  )
}
