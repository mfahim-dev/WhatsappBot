'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Bot, CalendarCheck, FlaskConical, MessageCircle, PauseCircle, Settings2 } from 'lucide-react'
import api from '@/lib/api'

type Business = {
  id: string; name: string; industry: string; whatsappPhoneNumber?: string; isBotPaused: boolean;
  messagesUsedThisMonth: number; monthlyMessageLimit: number;
  setupCompletion: number;
  _count: { conversations: number; leads: number }
}

export default function DashboardPage() {
  const [business, setBusiness] = useState<Business | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/businesses').then((response: any) => setBusiness(response.data?.[0] || null)).finally(() => setLoading(false))
  }, [])

  if (loading) return <DashboardSkeleton />
  if (!business) return (
    <div className="mx-auto max-w-3xl pt-10">
      <div className="rounded-[2rem] bg-white p-8 text-center shadow-sm sm:p-12">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e0eee6] text-[#174b3a]"><Bot /></span>
        <h1 className="display-font mt-6 text-4xl">Create your business assistant</h1>
        <p className="mx-auto mt-3 max-w-lg leading-7 text-[#68736f]">Select your business type and add the facts your assistant may use. Connect WhatsApp after the profile is ready.</p>
        <Link href="/dashboard/bot-config" className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#174b3a] px-6 py-3 font-semibold text-white">Start business setup <ArrowRight size={17} /></Link>
      </div>
    </div>
  )

  const usage = Math.min(100, Math.round((business.messagesUsedThisMonth / business.monthlyMessageLimit) * 100))
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium capitalize text-[#73807a]">{business.industry.replace(/_/g, ' ')} overview</p><h1 className="display-font mt-1 text-4xl sm:text-5xl">Good day, {business.name}</h1></div>
        <Link href={`/dashboard/bot-config?id=${business.id}`} className="inline-flex items-center justify-center gap-2 rounded-full border border-[#d1d8d3] bg-white px-5 py-3 text-sm font-semibold"><Settings2 size={17} />Edit assistant</Link>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <Stat icon={<MessageCircle />} label="Conversations" value={business._count.conversations} detail="All customer threads" />
        <Stat icon={<CalendarCheck />} label="Customer leads" value={business._count.leads} detail="Order, booking, or sales intent" />
        <Stat icon={<PauseCircle />} label="Assistant status" value={business.isBotPaused ? 'Paused' : 'Active'} detail={business.whatsappPhoneNumber ? `+${business.whatsappPhoneNumber}` : 'WhatsApp not connected'} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_.6fr]">
        <section className="rounded-[1.7rem] bg-[#174b3a] p-7 text-white sm:p-8">
          <div className="flex items-center justify-between"><div><p className="text-sm text-[#b9d0c6]">Pilot checklist</p><h2 className="mt-1 text-2xl font-semibold">Get ready for the first enquiry</h2></div><Bot className="text-[#9fc3b3]" /></div>
          <div className="mt-7 space-y-3">
            <Checklist done={business.setupCompletion === 100} title={`Business profile ${business.setupCompletion}% complete`} />
            <Checklist done={Boolean(business.whatsappPhoneNumber)} title="WhatsApp Cloud API connected" />
            <Checklist done={business._count.conversations > 0} title="First test conversation completed" />
          </div>
          <div className="mt-7 flex flex-wrap gap-5"><Link href="/dashboard/test-assistant" className="inline-flex items-center gap-2 text-sm font-semibold text-white"><FlaskConical size={16} />Test assistant</Link><Link href={`/dashboard/bot-config?id=${business.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-white">Continue setup <ArrowRight size={16} /></Link></div>
        </section>
        <section className="rounded-[1.7rem] bg-white p-7 shadow-sm">
          <p className="text-sm text-[#73807a]">Monthly usage</p><p className="mt-3 text-3xl font-semibold">{business.messagesUsedThisMonth}<span className="text-base font-normal text-[#89928e]"> / {business.monthlyMessageLimit}</span></p>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-[#e8ede9]"><div className="h-full rounded-full bg-[#e8866b]" style={{ width: `${usage}%` }} /></div>
          <p className="mt-4 text-sm leading-6 text-[#73807a]">AI replies used in the current billing cycle.</p>
          <Link href="/dashboard/billing" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#174b3a]">View plan <ArrowRight size={15} /></Link>
        </section>
      </div>
    </div>
  )
}

function Stat({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string | number; detail: string }) {
  return <div className="rounded-[1.5rem] bg-white p-6 shadow-sm"><div className="flex items-center gap-2 text-sm text-[#73807a]"><span className="text-[#3d725e]">{icon}</span>{label}</div><p className="mt-5 text-3xl font-semibold">{value}</p><p className="mt-1 text-sm text-[#8a9490]">{detail}</p></div>
}
function Checklist({ done, title }: { done: boolean; title: string }) { return <div className="flex items-center gap-3 rounded-xl bg-white/[.07] px-4 py-3 text-sm"><span className={`grid h-5 w-5 place-items-center rounded-full ${done ? 'bg-[#b9dec9] text-[#174b3a]' : 'border border-white/30'}`}>{done ? '✓' : ''}</span>{title}</div> }
function DashboardSkeleton() { return <div className="mx-auto max-w-6xl animate-pulse"><div className="h-12 w-72 rounded-xl bg-[#e2e5e1]" /><div className="mt-8 grid gap-4 sm:grid-cols-3">{[1,2,3].map((x) => <div key={x} className="h-40 rounded-3xl bg-white" />)}</div></div> }
