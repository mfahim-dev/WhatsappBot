'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Menu, Sparkles, X } from 'lucide-react'

const links = [
  ['/#how-it-works', 'How it works'],
  ['/#customize', 'Solutions'],
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
] as const

export function PublicHeader() {
  const [open, setOpen] = useState(false)

  return <header className="sticky top-0 z-50 border-b border-line/80 bg-white/90 backdrop-blur-xl">
    <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-5 px-4 sm:px-6 lg:px-10">
      <Link href="/" className="flex min-w-0 items-center gap-3 text-[15px] font-extrabold tracking-[-0.02em] text-ink" onClick={() => setOpen(false)}><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-sm"><Sparkles size={18} /></span><span className="truncate">WhatsApp Assistant</span></Link>
      <nav className="hidden items-center gap-7 text-[13px] font-semibold text-muted md:flex" aria-label="Main navigation">
        {links.map(([href, label]) => <Link key={href} href={href} className="transition hover:text-brand">{label}</Link>)}
        <Link href="/login" className="transition hover:text-brand">Sign in</Link>
        <Link href="/signup" className="ui-button-primary min-h-10 px-5 py-2 text-[13px]">Start pilot <ArrowRight size={15} /></Link>
      </nav>
      <button type="button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-white text-ink md:hidden">{open ? <X size={20} /> : <Menu size={20} />}</button>
    </div>
    {open && <nav className="border-t border-line bg-white px-4 pb-5 pt-3 shadow-lg md:hidden" aria-label="Mobile navigation"><div className="mx-auto grid max-w-7xl gap-1">{links.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="rounded-xl px-4 py-3 text-sm font-semibold text-muted hover:bg-surface-subtle hover:text-brand">{label}</Link>)}<div className="mt-2 grid grid-cols-2 gap-2"><Link href="/login" onClick={() => setOpen(false)} className="ui-button-secondary">Sign in</Link><Link href="/signup" onClick={() => setOpen(false)} className="ui-button-primary">Start pilot</Link></div></div></nav>}
  </header>
}
