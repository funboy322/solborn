import Link from 'next/link'

export function SiteFooter() {
  return (
    <footer className="flex flex-wrap justify-between gap-x-8 gap-y-3 border-t-[1.5px] border-[#0A0A0A] pb-10 pt-6 text-[13px] leading-normal text-[#555555]">
      <p className="m-0 max-w-[560px]">
        Memecoins are extremely high risk and most go to zero. Nothing here is financial advice.
        Only launch or buy what you can afford to lose.
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/about" className="text-[#555555]">About</Link>
        <Link href="/privacy" className="text-[#555555]">Privacy</Link>
        <a href="https://x.com/solborn_xyz" className="text-[#555555]" rel="noopener">X</a>
        <a href="https://github.com/funboy322/solborn" className="text-[#555555]" rel="noopener">GitHub</a>
      </div>
    </footer>
  )
}
