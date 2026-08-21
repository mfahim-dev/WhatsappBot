'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Building2, Clock, MessageCircle, Receipt, Sparkles, TrendingUp } from 'lucide-react'
import api from '@/lib/api'
import type { AdminPaymentItem, AdminUsageOverview } from '@shared/types'
import { peekQuery, queryOnce } from '@/lib/queryCache'

export default function AdminOverviewPage() {
  const cached = peekQuery<{ overview: AdminUsageOverview; pending: AdminPaymentItem[] }>('admin:overview')
  const [overview, setOverview] = useState<AdminUsageOverview | null>(cached?.overview || null)
  const [pending, setPending] = useState<AdminPaymentItem[]>(cached?.pending || [])
  const [loading, setLoading] = useState(!cached)

  useEffect(() => {
    let active = true
    queryOnce('admin:overview', async () => {
      const [overviewResponse, pendingResponse]: any[] = await Promise.all([api.get('/admin/usage/overview'), api.get('/admin/payments/pending')])
      return { overview: overviewResponse.data, pending: pendingResponse.data || [] }
    }, 20_000).then((data) => {
        if (!active) return
        setOverview(data.overview)
        setPending(data.pending)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const metrics = [
    ['Estimated MRR', `PKR ${(overview?.estimatedMrrPkr || 0).toLocaleString()}`, TrendingUp],
    ['Active businesses', `${overview?.activeBusinesses || 0} / ${overview?.totalBusinesses || 0}`, Building2],
    ['AI replies this month', (overview?.totalAiRepliesThisMonth || 0).toLocaleString(), MessageCircle],
    ['Awaiting review', String(overview?.pendingPaymentsCount || 0), Clock],
  ] as const

  return (
    <div className="space-y-7">
      <div>
        <p className="page-eyebrow">Platform operations</p>
        <h1 className="page-title mt-2 text-4xl sm:text-5xl">Admin Control Center</h1>
        <p className="page-copy mt-3 max-w-2xl text-sm">Monitor tenant health, plan distribution, AI usage, quotas, payment evidence, and accountable administrator actions from one place.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value, Icon]) => <section key={label} className="card-shadow rounded-2xl border border-line bg-white p-5"><div className="flex items-center justify-between text-muted"><span className="text-xs font-semibold uppercase tracking-wide">{label}</span><Icon size={17} /></div>{loading ? <div className="mt-3 h-8 w-24 animate-pulse rounded-lg bg-line" /> : <p className="mt-3 text-2xl font-bold text-ink">{value}</p>}</section>)}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
      <section className="card-shadow rounded-3xl border border-line bg-white p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Pending payment requests</h2><p className="text-xs text-muted">Only approve references you have independently verified.</p></div><Link href="/admin/payments" className="inline-flex items-center gap-1 text-xs font-semibold text-brand">Open queue <ArrowRight size={14} /></Link></div>
        <div className="mt-4 divide-y divide-line">
          {pending.length === 0 ? <p className="py-8 text-center text-sm text-muted">No payments need review.</p> : pending.slice(0, 5).map((payment) => <div key={payment.id} className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center"><div><p className="font-mono text-xs font-bold">{payment.referenceId}</p><p className="text-xs text-muted">{payment.business?.name} · {payment.transactionRef || 'Transaction reference not submitted'}</p></div><div className="flex items-center gap-2"><span className="text-sm font-bold">PKR {payment.amount.toLocaleString()}</span><Receipt size={15} className="text-brand" /></div></div>)}
        </div>
      </section>
      <section className="card-shadow rounded-3xl border border-line bg-white p-6">
        <div className="flex items-center gap-2 text-brand"><Sparkles size={17} /><p className="page-eyebrow">Tenant plan distribution</p></div>
        <h2 className="mt-2 text-xl font-semibold">Active plan breakdown</h2>
        <div className="mt-5 space-y-3">
          {[
            ['Managed Pilot', overview?.activePlanBreakdown?.pilot || 0, 'bg-brand'],
            ['Growth', overview?.activePlanBreakdown?.growth || 0, 'bg-accent'],
            ['Free sandbox', overview?.activePlanBreakdown?.free || 0, 'bg-subtle'],
          ].map(([label, count, color]) => <div key={String(label)} className="flex items-center justify-between rounded-2xl border border-line p-4"><span className="flex items-center gap-3 text-sm font-semibold"><i className={`h-2.5 w-2.5 rounded-full ${color}`} />{label}</span><strong>{count}</strong></div>)}
        </div>
        <Link prefetch href="/admin/tenants" className="ui-button-secondary mt-5 w-full">Manage all tenants <ArrowRight size={15} /></Link>
      </section>
      </div>
    </div>
  )
}
