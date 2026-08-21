'use client'

import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Select from './Select'

interface DateTimePickerProps {
  label: string
  value: string
  onChange: (value: string) => void
  max?: Date
  required?: boolean
  className?: string
}

const pad = (value: number) => String(value).padStart(2, '0')
const toValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
const parseValue = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

export default function DateTimePicker({ label, value, onChange, max, required = false, className = '' }: DateTimePickerProps) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const selected = parseValue(value)
  const latest = max || new Date()
  const [open, setOpen] = useState(false)
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const base = selected || latest
    return new Date(base.getFullYear(), base.getMonth(), 1)
  })

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [open])

  const days = useMemo(() => {
    const blanks = visibleMonth.getDay()
    const count = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate()
    return [...Array(blanks).fill(null), ...Array.from({ length: count }, (_, index) => new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), index + 1))]
  }, [visibleMonth])

  const update = (parts: { day?: Date; hour?: number; minute?: number; period?: 'AM' | 'PM' }) => {
    const base = selected ? new Date(selected) : new Date(latest)
    base.setSeconds(0, 0)
    if (parts.day) base.setFullYear(parts.day.getFullYear(), parts.day.getMonth(), parts.day.getDate())
    const currentPeriod = base.getHours() >= 12 ? 'PM' : 'AM'
    const hour12 = parts.hour ?? (base.getHours() % 12 || 12)
    const period = parts.period ?? currentPeriod
    base.setHours((hour12 % 12) + (period === 'PM' ? 12 : 0), parts.minute ?? base.getMinutes(), 0, 0)
    if (base > latest) {
      if (sameDay(base, latest)) base.setHours(latest.getHours(), latest.getMinutes(), 0, 0)
      else return
    }
    onChange(toValue(base))
  }

  const hour12 = selected ? selected.getHours() % 12 || 12 : latest.getHours() % 12 || 12
  const minute = selected?.getMinutes() ?? latest.getMinutes()
  const period = (selected?.getHours() ?? latest.getHours()) >= 12 ? 'PM' : 'AM'
  const nextMonthDisabled = visibleMonth.getFullYear() > latest.getFullYear() || (visibleMonth.getFullYear() === latest.getFullYear() && visibleMonth.getMonth() >= latest.getMonth())

  return <div ref={rootRef} className={`relative ${className}`}>
    <span id={`${id}-label`} className="mb-1.5 block text-xs font-semibold">{label}{required && <span className="text-red-700"> *</span>}</span>
    <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`} onClick={() => setOpen((current) => !current)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[.9rem] border border-line bg-white px-4 py-3 text-left text-sm outline-none transition hover:border-[#bccbc2] focus:border-brand-mid focus:ring-4 focus:ring-brand/10">
      <span id={`${id}-value`} className={selected ? 'font-medium text-ink' : 'text-muted'}>{selected ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(selected) : 'Choose date and time'}</span>
      <CalendarDays size={17} className="shrink-0 text-muted" />
    </button>
    {open && <div role="dialog" aria-label={`${label} picker`} className="absolute left-0 z-[90] mt-2 w-[min(20rem,calc(100vw-3rem))] rounded-3xl border border-line bg-white p-4 shadow-2xl shadow-brand-deep/15">
      <div className="flex items-center justify-between"><button type="button" aria-label="Previous month" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))} className="ui-icon-button"><ChevronLeft size={18} /></button><strong className="text-sm">{new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(visibleMonth)}</strong><button type="button" aria-label="Next month" disabled={nextMonthDisabled} onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))} className="ui-icon-button disabled:cursor-not-allowed disabled:opacity-30"><ChevronRight size={18} /></button></div>
      <div className="mt-3 grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-wide text-muted">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <span key={day} className="py-1">{day}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">{days.map((day, index) => day ? <button key={day.toISOString()} type="button" disabled={day > latest} aria-label={new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(day)} aria-pressed={Boolean(selected && sameDay(day, selected))} onClick={() => update({ day })} className={`aspect-square rounded-xl text-xs font-semibold transition ${selected && sameDay(day, selected) ? 'bg-brand text-white shadow-sm' : sameDay(day, new Date()) ? 'bg-brand-soft text-brand' : 'hover:bg-surface-subtle'} disabled:cursor-not-allowed disabled:text-line`}>{day.getDate()}</button> : <span key={`blank-${index}`} />)}</div>
      <div className="mt-4 border-t border-line pt-4"><div className="mb-2 flex items-center gap-2 text-xs font-semibold"><Clock size={15} className="text-brand" />Payment time</div><div className="grid grid-cols-[1fr_1fr_.9fr] gap-2"><Select ariaLabel="Hour" value={String(hour12)} onChange={(next) => update({ hour: Number(next) })} buttonClassName="px-3 py-2" options={Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: pad(index + 1) }))} /><Select ariaLabel="Minute" value={String(minute)} onChange={(next) => update({ minute: Number(next) })} buttonClassName="px-3 py-2" options={Array.from({ length: 60 }, (_, index) => ({ value: String(index), label: pad(index) }))} /><Select ariaLabel="AM or PM" value={period} onChange={(next) => update({ period: next as 'AM' | 'PM' })} buttonClassName="px-3 py-2" options={[{ value: 'AM', label: 'AM' }, { value: 'PM', label: 'PM' }]} /></div></div>
      <div className="mt-4 flex items-center justify-between border-t border-line pt-3"><button type="button" onClick={() => { const now = new Date(); setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1)); onChange(toValue(now)) }} className="text-xs font-semibold text-brand">Use current time</button><button type="button" disabled={!selected} onClick={() => setOpen(false)} className="rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">Done</button></div>
    </div>}
  </div>
}
