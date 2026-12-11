'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Bot, CalendarClock, CreditCard, FlaskConical, LayoutDashboard, LogOut, MessagesSquare, PackageCheck, Sparkles, Target } from 'lucide-react'
import api from '@/lib/api'
import { clearBusinessSelectionCache, useBusinessSelection } from '@/hooks/useBusinessSelection'
import { ACTIVE_BUSINESS_KEY, setActiveBusinessId } from '@/lib/activeBusiness'
import { clearQueryCache } from '@/lib/queryCache'
import Select from '@/components/ui/Select'

const links = [
  ['/dashboard', 'Overview', 'Home', LayoutDashboard],
  ['/dashboard/bot-config', 'Business setup', 'Setup', Bot],
  ['/dashboard/appointments', 'Appointments', 'Slots', CalendarClock],
  ['/dashboard/orders', 'COD orders', 'Orders', PackageCheck],
  ['/dashboard/test-assistant', 'Test assistant', 'Test', FlaskConical],
  ['/dashboard/conversations', 'Conversations', 'Inbox', MessagesSquare],
  ['/dashboard/leads', 'Leads', 'Leads', Target],
  ['/dashboard/billing', 'Plan & usage', 'Plan', CreditCard],
] as const

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { businesses, businessId } = useBusinessSelection()
  const logout = async () => {
    try { await api.post('/auth/logout') } finally {
      clearQueryCache()
      clearBusinessSelectionCache()
      window.localStorage.removeItem(ACTIVE_BUSINESS_KEY)
      router.replace('/login')
      router.refresh()
    }
  }

  useEffect(() => {
    api.get('/auth/me').catch(() => router.replace('/login'))
    links.forEach(([href]) => router.prefetch(href))
  }, [router])

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 z-40 border-b border-white/10 bg-brand-deep p-3 text-white shadow-lg shadow-brand-deep/10 sm:p-4 lg:fixed lg:inset-y-0 lg:w-[260px] lg:border-b-0 lg:p-5 lg:shadow-none">
        <div className="flex items-center justify-between gap-3"><Link href="/dashboard" className="flex min-w-0 items-center gap-3 px-2 py-2 font-semibold"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10"><Sparkles size={18} /></span><span className="truncate">WhatsApp Assistant</span></Link><button onClick={() => void logout()} aria-label="Sign out" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-brand-soft hover:bg-white/10 hover:text-white lg:hidden"><LogOut size={18} /></button></div>
        {businesses.length > 0 && <div className="mt-3 rounded-xl border border-white/10 bg-white/[.07] p-2.5 lg:mt-5 lg:p-3"><Select label="Active business" dark value={businessId} onChange={setActiveBusinessId} options={businesses.map((business) => ({ value: business.id, label: business.name }))} /></div>}
        <nav className="mt-6 hidden space-y-1.5 lg:block" aria-label="Dashboard navigation">
          {links.map(([href, label, , Icon]) => {
            const active = pathname === href
            return <Link prefetch key={href} href={href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active ? 'bg-white text-brand card-shadow' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}><Icon size={18} />{label}</Link>
          })}
        </nav>
        <div className="mt-5 hidden border-t border-white/10 pt-4 lg:absolute lg:bottom-5 lg:left-5 lg:right-5 lg:block">
          <button onClick={() => void logout()} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-brand-soft hover:bg-white/10 hover:text-white"><LogOut size={18} />Sign out</button>
        </div>
      </aside>
      <nav className="mobile-bottom-nav scrollbar-none fixed inset-x-0 bottom-0 z-50 flex overflow-x-auto border-t border-line bg-white/95 px-1 pt-1.5 shadow-[0_-8px_30px_rgba(15,49,37,.10)] backdrop-blur-xl lg:hidden" aria-label="Dashboard navigation">
        {links.map(([href, , mobileLabel, Icon]) => { const active = pathname === href; return <Link prefetch key={href} href={href} className={`flex min-w-[54px] flex-1 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-bold transition ${active ? 'text-brand' : 'text-subtle'}`}><span className={`grid h-7 w-9 place-items-center rounded-full ${active ? 'bg-brand-soft' : ''}`}><Icon size={17} /></span><span className="truncate">{mobileLabel}</span></Link> })}
      </nav>
      <main className="min-w-0 px-4 pb-28 pt-6 sm:px-8 sm:pt-8 lg:col-start-2 lg:px-12 lg:py-10">{children}</main>
    </div>
  )
}
