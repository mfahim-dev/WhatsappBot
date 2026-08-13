'use client'

import { useEffect, useState } from 'react'
import { Check, MessageCircle, Receipt, Sparkles } from 'lucide-react'
import api from '@/lib/api'

type Billing = { subscription: { status: string }; usage: { messagesUsedThisMonth: number; monthlyMessageLimit: number; percentageUsed: number }; billingCycleStart: string }

export default function BillingPage() {
  const [billing, setBilling] = useState<Billing | null>(null)
  useEffect(() => { (async () => { const businesses: any = await api.get('/businesses'); const id = businesses.data?.[0]?.id; if (id) { const response: any = await api.get(`/billing/${id}/info`); setBilling(response.data) } })().catch(() => undefined) }, [])
  const used = billing?.usage.messagesUsedThisMonth || 0
  const limit = billing?.usage.monthlyMessageLimit || 100
  const percentage = Math.min(100, billing?.usage.percentageUsed || 0)
  return (
    <div className="mx-auto max-w-5xl">
      <div><p className="text-sm font-medium text-[#73807a]">Pilot commercial plan</p><h1 className="display-font mt-1 text-4xl sm:text-5xl">Plan & usage</h1><p className="mt-3 max-w-2xl leading-7 text-[#6d7873]">The MVP uses managed invoicing while we validate the service with early businesses. Online subscriptions can be added after the pilot.</p></div>
      <div className="mt-8 grid gap-5 lg:grid-cols-[.7fr_1.3fr]">
        <section className="rounded-[1.7rem] bg-white p-7 shadow-sm"><div className="flex items-center gap-2 text-sm text-[#73807a]"><MessageCircle size={17} />Current usage</div><p className="mt-6 text-4xl font-semibold">{used}<span className="text-base font-normal text-[#89928e]"> / {limit}</span></p><div className="mt-5 h-2.5 overflow-hidden rounded-full bg-[#e8ede9]"><div className="h-full rounded-full bg-[#e8866b]" style={{ width: `${percentage}%` }} /></div><p className="mt-4 text-sm leading-6 text-[#78827e]">Each AI-generated customer reply counts as one message.</p><div className="mt-7 border-t border-[#ecefec] pt-5"><p className="text-xs uppercase tracking-[.14em] text-[#909895]">Status</p><p className="mt-2 font-semibold capitalize">{billing?.subscription.status || 'Pilot'}</p></div></section>
        <section className="relative overflow-hidden rounded-[1.7rem] bg-[#174b3a] p-7 text-white sm:p-8"><div className="absolute right-0 top-0 h-48 w-48 translate-x-14 -translate-y-14 rounded-full border-[35px] border-white/[.05]" /><div className="relative"><div className="flex items-center gap-2 text-sm text-[#b9d0c6]"><Sparkles size={17} />Managed pilot</div><div className="mt-5 flex items-end gap-2"><p className="text-4xl font-semibold">PKR 12,000</p><span className="pb-1 text-[#b9d0c6]">/ month</span></div><p className="mt-3 text-sm text-[#b9d0c6]">Recommended launch pricing for the first design-partner businesses.</p><div className="mt-7 grid gap-3 sm:grid-cols-2">{['One business and WhatsApp number', 'Custom knowledge setup', 'Conversation inbox and takeover', 'Monthly assistant improvements', 'Usage and lead tracking', 'Managed support'].map((item) => <p key={item} className="flex items-center gap-2 text-sm"><span className="grid h-5 w-5 place-items-center rounded-full bg-white/10"><Check size={12} /></span>{item}</p>)}</div><button className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#174b3a]"><Receipt size={16} />Request pilot invoice</button></div></section>
      </div>
      <p className="mt-5 rounded-2xl bg-[#eee9df] px-5 py-4 text-sm leading-6 text-[#69736f]">Meta WhatsApp template-message charges, when applicable, should be billed separately from the software subscription.</p>
    </div>
  )
}
