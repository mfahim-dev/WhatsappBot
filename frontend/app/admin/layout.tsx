'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Building2, History, LayoutDashboard, LogOut, Receipt, ShieldCheck } from 'lucide-react'
import api from '@/lib/api'
import type { User } from '@shared/types'
import { clearQueryCache } from '@/lib/queryCache'

const links = [
  ['/admin', 'Overview', LayoutDashboard],
  ['/admin/payments', 'Payments', Receipt],
  ['/admin/tenants', 'Tenants & quotas', Building2],
  ['/admin/logs', 'Audit log', History],
] as const

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [admin, setAdmin] = useState<User | null>(null)
  const isLogin = pathname === '/admin/login'

  useEffect(() => {
    if (isLogin) return
    let active = true
    api.get('/auth/admin-me')
      .then((response: any) => {
        if (active) setAdmin(response?.data?.user || null)
      })
      .catch(() => {
        if (active) router.replace('/admin/login')
      })
    return () => { active = false }
  }, [isLogin, router])

  useEffect(() => {
    if (!isLogin) links.forEach(([href]) => router.prefetch(href))
  }, [isLogin, router])

  if (isLogin) return <>{children}</>

  if (!admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-deep text-brand-soft">
        <span className="h-7 w-7 animate-spin rounded-full border-2 border-current border-t-transparent" aria-label="Checking administrator session" />
      </div>
    )
  }

  const logout = async () => {
    try { await api.post('/auth/admin-logout') } finally {
      clearQueryCache()
      router.replace('/admin/login')
      router.refresh()
    }
  }

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="sticky top-0 z-40 border-b border-white/10 bg-brand-deep p-4 text-white shadow-lg shadow-brand-deep/10 lg:fixed lg:inset-y-0 lg:w-[250px] lg:border-r lg:p-6 lg:shadow-none">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand-deep"><ShieldCheck size={21} /></span>
          <div className="min-w-0 flex-1"><p className="truncate font-bold">Admin Control Center</p><p className="text-[10px] text-brand-soft">PLATFORM OPERATIONS</p></div>
          <button type="button" onClick={() => void logout()} aria-label="Sign out" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-300 hover:bg-red-500/10 lg:hidden"><LogOut size={17} /></button>
        </div>
        <div className="mt-4 hidden rounded-xl border border-white/10 bg-white/5 p-3 text-xs lg:block">
          <p className="truncate font-semibold">{admin.fullName}</p>
          <p className="truncate text-[11px] text-brand-soft">{admin.email}</p>
        </div>
        <nav className="mt-6 hidden space-y-1 lg:block" aria-label="Owner navigation">
          {links.map(([href, label, Icon]) => {
            const active = pathname === href
            return <Link prefetch key={href} href={href} className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active ? 'bg-white text-brand card-shadow' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}><Icon size={16} />{label}</Link>
          })}
        </nav>
        <button type="button" onClick={() => void logout()} className="mt-8 hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-red-300 hover:bg-red-500/10 lg:absolute lg:bottom-6 lg:left-6 lg:flex lg:w-[202px]"><LogOut size={16} />Sign out</button>
      </aside>
      <nav className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-50 grid grid-cols-4 border-t border-line bg-white/95 px-1 pt-1.5 shadow-[0_-8px_30px_rgba(15,49,37,.10)] backdrop-blur-xl lg:hidden" aria-label="Owner navigation">{links.map(([href, label, Icon]) => { const active = pathname === href; return <Link prefetch key={href} href={href} className={`flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[9px] font-bold ${active ? 'text-brand' : 'text-subtle'}`}><span className={`grid h-7 w-10 place-items-center rounded-full ${active ? 'bg-brand-soft' : ''}`}><Icon size={17} /></span><span className="truncate">{label === 'Tenants & quotas' ? 'Tenants' : label}</span></Link> })}</nav>
      <main className="min-w-0 px-4 pb-28 pt-6 sm:px-8 sm:pt-8 lg:col-start-2 lg:px-12 lg:py-10"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  )
}
