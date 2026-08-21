'use client'

import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

export interface SelectOption {
  value: string
  label: string
}

interface SelectProps {
  value: string
  onChange: (value: string) => void
  options: readonly SelectOption[]
  label?: string
  ariaLabel?: string
  dark?: boolean
  className?: string
  buttonClassName?: string
}

export default function Select({ value, onChange, options, label, ariaLabel, dark = false, className = '', buttonClassName = '' }: SelectProps) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [open, setOpen] = useState(false)
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
  const selected = options[selectedIndex]

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const focusOption = (index: number) => {
    const safeIndex = (index + options.length) % options.length
    optionRefs.current[safeIndex]?.focus()
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && <span id={`${id}-label`} className={`mb-2 block text-sm font-medium ${dark ? 'text-brand-soft' : 'text-ink'}`}>{label}</span>}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={label ? `${id}-label ${id}-value` : undefined}
        aria-label={!label ? ariaLabel : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            window.setTimeout(() => focusOption(selectedIndex + (event.key === 'ArrowDown' ? 1 : -1)), 0)
          }
        }}
        className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-[.9rem] border px-4 py-3 text-left text-sm font-semibold outline-none transition focus:ring-4 ${dark ? 'border-white/15 bg-white/[.08] text-white hover:border-white/30 focus:border-white/30 focus:ring-white/10' : 'border-line bg-white text-ink hover:border-[#bccbc2] focus:border-brand-mid focus:ring-brand/10'} ${buttonClassName}`}
      >
        <span id={`${id}-value`} className="truncate">{selected?.label || 'Select an option'}</span>
        <ChevronDown size={17} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''} ${dark ? 'text-brand-soft' : 'text-muted'}`} />
      </button>
      {open && (
        <div className={`absolute left-0 right-0 z-[80] mt-2 overflow-hidden rounded-2xl border p-1.5 shadow-2xl ${dark ? 'border-white/15 bg-brand-deep text-white shadow-black/30' : 'border-line bg-white text-ink shadow-brand-deep/15'}`}>
          <div role="listbox" aria-labelledby={label ? `${id}-label` : undefined} aria-label={!label ? ariaLabel : undefined} className="max-h-72 overflow-y-auto overscroll-contain p-0.5">
            {options.map((option, index) => {
              const active = option.value === value
              return (
                <button
                  key={option.value}
                  ref={(node) => { optionRefs.current[index] = node }}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(option.value); setOpen(false) }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault()
                      focusOption(index + (event.key === 'ArrowDown' ? 1 : -1))
                    }
                    if (event.key === 'Escape' || event.key === 'Tab') setOpen(false)
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${active ? (dark ? 'bg-white text-brand-deep' : 'bg-brand-soft text-brand-dark') : (dark ? 'text-white/75 hover:bg-white/10 hover:text-white' : 'hover:bg-surface-subtle')}`}
                >
                  <span className="truncate">{option.label}</span>
                  {active && <Check size={16} className="shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
