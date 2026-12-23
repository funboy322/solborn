export function Section({
  title,
  note,
  action,
  error,
  children,
}: {
  title: string
  note?: string
  action?: React.ReactNode
  error?: string | null
  children: React.ReactNode
}) {
  return (
    <section className="border-t-[1.5px] border-[#0A0A0A] py-10">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
        <h2 className="text-sm font-medium text-[#555555]">{title}</h2>
        {note && <p className="m-0 max-w-[360px] text-sm leading-snug">{note}</p>}
        {action}
      </div>
      {error && (
        <p role="alert" className="mb-4 text-sm font-bold text-[#B42318]">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-6">{children}</div>
    </section>
  )
}
