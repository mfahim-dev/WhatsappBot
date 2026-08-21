'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Building2, Clock, MessageCircle, Receipt, TrendingUp } from 'lucide-react'
import api from '@/lib/api'
import type { AdminPaymentItem, AdminUsageOverview } from '@shared/types'

export default function AdminOverviewPage() {
  const [overview, setOverview] = useState<AdminUsageOverview | null>(null)
  const [pending, setPending] = useState<AdminPaymentItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    Promise.all([api.get('/admin/usage/overview'), api.get('/admin/payments/pending')])
      .then(([overviewResponse, pendingResponse]: any[]) => {
        if (!active) return
        setOverview(overviewResponse.data)
        setPending(pendingResponse.data)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  if (loading) return <p className="py-20 text-center text-sm text-[#73807a]">Loading owner overview…</p>

  const metrics = [
    ['Estimated MRR', `PKR ${(overview?.estimatedMrrPkr || 0).toLocaleString()}`, TrendingUp],
    ['Active businesses', `${overview?.activeBusinesses || 0} / ${overview?.totalBusinesses || 0}`, Building2],
    ['AI replies this month', (overview?.totalAiRepliesThisMonth || 0).toLocaleString(), MessageCircle],
    ['Awaiting review', String(overview?.pendingPaymentsCount || 0), Clock],
  ] as const

  return (
    <div className="space-y-7">
      <div className="rounded-3xl bg-[#0d2820] p-7 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#96dfb9]">Website owner</p>
        <h1 className="mt-2 text-3xl font-bold">Manual payment control</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#b8d4c9]">Review bank or Raast transaction references and activate customer plans only after you confirm funds in your own account.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value, Icon]) => <section key={label} className="rounded-2xl border border-[#e0e4e0] bg-white p-5"><div className="flex items-center justify-between text-[#73807a]"><span className="text-xs font-semibold uppercase">{label}</span><Icon size={17} /></div><p className="mt-3 text-2xl font-bold text-[#17201d]">{value}</p></section>)}
      </div>

      <section className="rounded-3xl border border-[#e0e4e0] bg-white p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Pending payment requests</h2><p className="text-xs text-[#73807a]">Only approve references you have independently verified.</p></div><Link href="/admin/payments" className="inline-flex items-center gap-1 text-xs font-semibold text-[#174b3a]">Open queue <ArrowRight size={14} /></Link></div>
        <div className="mt-4 divide-y divide-[#edf0ed]">
          {pending.length === 0 ? <p className="py-8 text-center text-sm text-[#73807a]">No payments need review.</p> : pending.slice(0, 5).map((payment) => <div key={payment.id} className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center"><div><p className="font-mono text-xs font-bold">{payment.referenceId}</p><p className="text-xs text-[#73807a]">{payment.business?.name} · {payment.transactionRef || 'Transaction reference not submitted'}</p></div><div className="flex items-center gap-2"><span className="text-sm font-bold">PKR {payment.amount.toLocaleString()}</span><Receipt size={15} className="text-[#174b3a]" /></div></div>)}
        </div>
      </section>
    </div>
  )
}
