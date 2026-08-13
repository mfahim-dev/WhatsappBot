'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Bot, CreditCard, FlaskConical, LayoutDashboard, LogOut, MessagesSquare, Sparkles } from 'lucide-react'
import { getToken, removeToken } from '@/lib/auth'

const links = [
  ['/dashboard', 'Overview', LayoutDashboard],
  ['/dashboard/bot-config', 'Business setup', Bot],
  ['/dashboard/test-assistant', 'Test assistant', FlaskConical],
  ['/dashboard/conversations', 'Conversations', MessagesSquare],
  ['/dashboard/billing', 'Plan & usage', CreditCard],
] as const

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const logout = () => { removeToken(); router.push('/login') }

  useEffect(() => {
    if (!getToken()) router.replace('/login')
  }, [router])

  return (
    <div className="min-h-screen bg-[#f5f4ef] lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="border-b border-[#e1e4df] bg-[#123e31] p-5 text-white lg:fixed lg:inset-y-0 lg:w-[260px] lg:border-b-0">
        <Link href="/dashboard" className="flex items-center gap-3 px-2 py-2 font-semibold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10"><Sparkles size={18} /></span>WhatsApp Assistant</Link>
        <nav className="mt-5 flex gap-2 overflow-x-auto lg:mt-10 lg:block lg:space-y-2">
          {links.map(([href, label, Icon]) => {
            const active = pathname === href
            return <Link key={href} href={href} className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${active ? 'bg-white text-[#174b3a]' : 'text-[#c4d8cf] hover:bg-white/10 hover:text-white'}`}><Icon size={18} />{label}</Link>
          })}
        </nav>
        <div className="mt-5 border-t border-white/10 pt-4 lg:absolute lg:bottom-5 lg:left-5 lg:right-5">
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#c4d8cf] hover:bg-white/10 hover:text-white"><LogOut size={18} />Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:col-start-2 lg:px-12 lg:py-10">{children}</main>
    </div>
  )
}
