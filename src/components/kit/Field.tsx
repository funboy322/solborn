'use client'

import { useId } from 'react'

const labelClass = 'text-sm font-medium text-[#555555]'

export function TextField({
  label,
  value,
  onChange,
  maxLength,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  maxLength?: number
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-12 border-0 border-b-[1.5px] border-[#0A0A0A] bg-transparent text-lg disabled:text-[#8C8C8C]"
      />
    </div>
  )
}

export function TextArea({
  label,
  value,
  onChange,
  maxLength,
  rows = 3,
  showCount = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  maxLength?: number
  rows?: number
  showCount?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className={labelClass}>{label}</label>
        {showCount && maxLength && (
          <span className="text-[13px] tabular-nums text-[#555555]">
            {value.length}/{maxLength}
          </span>
        )}
      </div>
      <textarea
        id={id}
        value={value}
        rows={rows}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        className="resize-y border-[1.5px] border-[#0A0A0A] bg-transparent p-3 text-base leading-normal"
      />
    </div>
  )
}
