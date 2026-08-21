'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { History, LayoutDashboard, LogOut, Receipt, ShieldCheck } from 'lucide-react'
import api from '@/lib/api'
import type { User } from '@shared/types'

const links = [
  ['/admin', 'Overview', LayoutDashboard],
  ['/admin/payments', 'Payments', Receipt],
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

  if (isLogin) return <>{children}</>

  if (!admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0d2820] text-[#96dfb9]">
        <span className="h-7 w-7 animate-spin rounded-full border-2 border-current border-t-transparent" aria-label="Checking administrator session" />
      </div>
    )
  }

  const logout = async () => {
    try { await api.post('/auth/admin-logout') } finally { router.replace('/admin/login') }
  }

  return (
    <div className="min-h-screen bg-[#f3f5f3] lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="border-b border-white/10 bg-[#0d2820] p-6 text-white lg:fixed lg:inset-y-0 lg:w-[250px] lg:border-r">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#96dfb9] text-[#0d2820]"><ShieldCheck size={21} /></span>
          <div><p className="font-bold">Owner Console</p><p className="text-[10px] text-[#96dfb9]">MANUAL BILLING</p></div>
        </div>
        <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-3 text-xs">
          <p className="truncate font-semibold">{admin.fullName}</p>
          <p className="truncate text-[11px] text-[#96dfb9]">{admin.email}</p>
        </div>
        <nav className="mt-6 space-y-1">
          {links.map(([href, label, Icon]) => {
            const active = pathname === href
            return <Link key={href} href={href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${active ? 'bg-[#96dfb9] font-semibold text-[#0d2820]' : 'text-[#c6dcd3] hover:bg-white/10'}`}><Icon size={16} />{label}</Link>
          })}
        </nav>
        <button type="button" onClick={() => void logout()} className="mt-8 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-red-300 hover:bg-red-500/10 lg:absolute lg:bottom-6 lg:left-6 lg:w-[202px]"><LogOut size={16} />Sign out</button>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:col-start-2 lg:px-12"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  )
}
