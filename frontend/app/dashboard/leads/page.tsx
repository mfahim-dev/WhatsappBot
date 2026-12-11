'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Activity, AlertCircle, Download, MessageSquare, Percent, Search, Target, TrendingUp, XCircle } from 'lucide-react'
import api from '@/lib/api'
import type { Lead, LeadAnalytics, LeadStats, LeadStatus } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { useInboxEvents } from '@/hooks/useInboxEvents'
import { SparklineChart } from '@/components/analytics/SparklineChart'
import Select from '@/components/ui/Select'
const stages: Array<[LeadStatus, string]> = [['new', 'New'], ['contacted', 'Contacted'], ['qualified', 'Qualified'], ['won', 'Won'], ['lost', 'Lost']]
const emptyStats: LeadStats = { total: 0, open: 0, new: 0, contacted: 0, qualified: 0, won: 0, lost: 0 }

export default function LeadsPage() {
  const { businessId, business, loading: businessLoading } = useBusinessSelection()
  const [leads, setLeads] = useState<Lead[]>([])
  const [stats, setStats] = useState<LeadStats>(emptyStats)
  const [analytics, setAnalytics] = useState<LeadAnalytics | null>(null)
  const [period, setPeriod] = useState<7 | 30 | 90>(30)
  const [analyticsLoading, setAnalyticsLoading] = useState(true)
  const [status, setStatus] = useState<'all' | LeadStatus>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Lead | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const loadLeads = useCallback(async (id: string, nextStatus = status) => {
    const response: any = await api.get(`/conversations/business/${id}/leads`, { params: { status: nextStatus, search: query } })
    setLeads(response.data?.data || [])
    setStats(response.data?.stats || emptyStats)
  }, [query, status])

  const loadAnalytics = useCallback(async (id: string) => {
    setAnalyticsLoading(true)
    try {
      const response: any = await api.get(`/conversations/business/${id}/leads/analytics`, { params: { period } })
      setAnalytics(response.data || null)
    } catch (error) {
      console.error('Failed to load lead analytics:', error)
      setAnalytics(null)
    } finally {
      setAnalyticsLoading(false)
    }
  }, [period])

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (businessId) return loadLeads(businessId).finally(() => setLoading(false))
      if (!businessLoading) setLoading(false)
    })
  }, [businessId, businessLoading, loadLeads])

  useEffect(() => {
    if (!businessId) return
    void Promise.resolve().then(() => loadAnalytics(businessId))
  }, [businessId, loadAnalytics])

  useInboxEvents(businessId, () => {
    void loadLeads(businessId)
    void loadAnalytics(businessId)
  })

  const updateLead = async (lead: Lead, changes: Partial<Lead>) => {
    setSaving(true)
    try {
      const response: any = await api.patch(`/conversations/leads/${lead.id}`, changes)
      const updated = response.data as Lead
      setSelected(updated)
      await Promise.all([loadLeads(businessId), loadAnalytics(businessId)])
    } finally { setSaving(false) }
  }

  const exportCsv = async () => {
    if (!businessId) return
    const params = new URLSearchParams()
    if (status !== 'all') params.append('status', status)
    const from = new Date()
    from.setDate(from.getDate() - period + 1)
    params.append('from', from.toISOString().slice(0, 10))
    const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'
    const queryStr = params.toString() ? `?${params.toString()}` : ''
    const exportUrl = `${base}/conversations/business/${businessId}/leads/export${queryStr}`

    try {
      const res = await fetch(exportUrl, { credentials: 'include' })
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${(business?.name || 'business').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-leads-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Failed to export leads CSV:', err)
    }
  }

  if (loading) return <div className="mx-auto max-w-6xl"><p className="page-eyebrow">Sales and booking pipeline</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Customer leads</h1><div className="mt-7 grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((item) => <div key={item} className="h-28 rounded-2xl bg-white card-shadow" />)}</div><div className="mt-5 h-[420px] animate-pulse rounded-3xl bg-white card-shadow" /></div>
  if (!businessId) return <EmptyState />

  return <div className="mx-auto max-w-6xl">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="page-eyebrow">Sales and booking pipeline</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Customer leads</h1><p className="page-copy mt-3 max-w-2xl text-sm">Understand demand, identify follow-ups, and move every booking, quotation, order, or consultation request toward a result.</p></div><div className="flex flex-wrap gap-2"><button onClick={() => void exportCsv()} className="ui-button-secondary"><Download size={17} />Export {period}-day CSV</button><Link href="/dashboard/conversations" className="ui-button-secondary"><MessageSquare size={17} />Open inbox</Link></div></div>

    <section className="mt-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-[#67756f]"><Activity size={15} className="text-brand" />Lead analytics</p><h2 className="display-font mt-1 text-2xl">Pipeline health and demand</h2></div><div className="flex w-fit rounded-full bg-[#f0f3f0] p-1" aria-label="Analytics period">{([7, 30, 90] as const).map((days) => <button key={days} type="button" onClick={() => setPeriod(days)} className={`rounded-full px-4 py-2 text-xs font-semibold transition ${period === days ? 'bg-brand text-white card-shadow' : 'text-muted'}`}>{days} days</button>)}</div></div>

      {analyticsLoading ? <div className="mt-6 grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((item) => <div key={item} className="h-28 rounded-2xl bg-surface-subtle" />)}</div> : <>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard icon={<Target size={17} />} label={`Leads in ${period} days`} value={analytics?.totalLeads || 0} detail={analytics?.growthRate === null || analytics?.growthRate === undefined ? 'No previous-period baseline' : `${analytics.growthRate >= 0 ? '+' : ''}${analytics.growthRate}% vs previous ${period} days`} tone="green" />
          <MetricCard icon={<TrendingUp size={17} />} label="Lead-to-win rate" value={`${analytics?.leadToWinRate || 0}%`} detail={`${analytics?.statusCounts.won || 0} won from ${analytics?.totalLeads || 0} leads`} tone="blue" />
          <MetricCard icon={<Percent size={17} />} label="Qualification rate" value={`${analytics?.qualificationRate || 0}%`} detail="Qualified or already won" tone="gold" />
          <MetricCard icon={<AlertCircle size={17} />} label="Needs follow-up" value={analytics?.needsFollowUp || 0} detail="New/contacted and idle for 48h" tone={(analytics?.needsFollowUp || 0) > 0 ? 'coral' : 'green'} />
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_.8fr]">
          <div className="rounded-2xl border border-line bg-white p-5 card-shadow"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted">Lead creation trend</p><h3 className="mt-1 font-semibold">New demand over time</h3></div><span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">{analytics?.totalLeads || 0} total</span></div><div className="mt-4"><SparklineChart data={analytics?.leadsPerDay || []} height={150} valueLabel="leads" /></div></div>
          <div className="rounded-2xl border border-line bg-white p-5 card-shadow"><div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wider text-muted">Pipeline distribution</p><span className="text-xs font-semibold text-brand">{analytics?.closedWinRate || 0}% win</span></div><div className="mt-4 space-y-2.5">{stages.map(([stage, label]) => <PipelineRow key={stage} label={label} value={analytics?.statusCounts[stage] || 0} total={analytics?.totalLeads || 0} status={stage} />)}</div></div>
        </div>
        <div className="mt-4 rounded-2xl border border-line bg-white p-5 card-shadow"><div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-end"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted">Customer demand</p><h3 className="mt-1 font-semibold">Top requested services</h3></div><span className="text-xs text-subtle">Based on captured lead details</span></div>{analytics?.topServices.length ? <div className="mt-3 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-4">{analytics.topServices.slice(0, 4).map((item, index) => <div key={item.service} className="flex min-w-0 items-center gap-3 border-t border-line py-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-mid">{index + 1}</span><span className="min-w-0 flex-1 truncate text-sm font-medium">{item.service}</span><span className="shrink-0 text-xs text-muted">{item.count} · {item.percentage}%</span></div>)}</div> : <p className="py-5 text-sm text-subtle">Requested services will appear after leads are captured.</p>}</div>
      </>}
    </section>

    <section className="mt-7 overflow-hidden rounded-3xl border border-line bg-white card-shadow">
      <div className="border-b border-line p-4 sm:p-5">
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Lead status filters">
          <FilterTab label="All leads" count={stats.total} active={status === 'all'} onClick={() => setStatus('all')} />
          {stages.map(([stage, label]) => <FilterTab key={stage} label={label} count={stats[stage]} active={status === stage} onClick={() => setStatus(stage)} />)}
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><label className="flex max-w-lg flex-1 items-center gap-2 rounded-xl bg-surface-subtle px-3 py-3 text-subtle"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone, service, or notes" className="w-full bg-transparent text-sm text-ink outline-none" /></label><span className="px-1 text-xs font-medium text-subtle">Showing {leads.length} {leads.length === 1 ? 'lead' : 'leads'}</span></div>
      </div>
      {leads.length === 0 ? <div className="px-6 py-16 text-center"><Target className="mx-auto text-[#9bad9f]" /><h2 className="mt-4 text-xl font-semibold">No leads in this view</h2><p className="mt-2 text-sm text-muted">Booking and sales intent from the Test Assistant or WhatsApp will appear here.</p></div> : <div className="divide-y divide-line">{leads.map((lead) => <button key={lead.id} onClick={() => setSelected(lead)} className="grid w-full gap-3 px-5 py-5 text-left transition hover:bg-surface-subtle sm:grid-cols-[1.2fr_1fr_150px_110px] sm:items-center"><div><p className="font-semibold">{lead.customerName || `+${lead.customerPhone}`}</p><p className="mt-1 text-xs text-subtle">+{lead.customerPhone}</p></div><div><p className="text-sm">{lead.requestedService || lead.notes || 'Service not captured yet'}</p><p className="mt-1 text-xs text-subtle">{new Date(lead.updatedAt).toLocaleDateString()}</p></div><StatusBadge status={lead.status} /><span className="text-sm font-semibold text-brand-mid">View details</span></button>)}</div>}
    </section>

    {selected && <LeadPanel lead={selected} saving={saving} close={() => setSelected(null)} save={(changes) => updateLead(selected, changes)} />}
  </div>
}

function LeadPanel({ lead, saving, close, save }: { lead: Lead; saving: boolean; close: () => void; save: (changes: Partial<Lead>) => void }) {
  const [form, setForm] = useState({ customerName: lead.customerName || '', requestedService: lead.requestedService || '', preferredTime: lead.preferredTime || '', notes: lead.notes || '', status: lead.status })
  return <div className="fixed inset-0 z-40 flex justify-end bg-[#10251d]/35" onMouseDown={(event) => { if (event.currentTarget === event.target) close() }}><aside className="h-full w-full max-w-lg overflow-y-auto bg-[#f8f7f2] p-6 shadow-2xl sm:p-8"><div className="flex items-start justify-between"><div><p className="text-sm text-muted">Lead details</p><h2 className="display-font mt-1 text-3xl">{lead.customerName || `+${lead.customerPhone}`}</h2><p className="mt-2 text-sm text-muted">+{lead.customerPhone}</p></div><button onClick={close} aria-label="Close lead details" className="rounded-full bg-white p-2"><XCircle size={20} /></button></div>
    <div className="mt-7 space-y-5 rounded-3xl bg-white p-6 card-shadow">
      <Select label="Pipeline stage" value={form.status} onChange={(value) => setForm({ ...form, status: value as LeadStatus })} options={stages.map(([value, label]) => ({ value, label }))} />
      <Field label="Customer name" value={form.customerName} set={(value) => setForm({ ...form, customerName: value })} placeholder="Customer name" />
      <Field label="Requested service" value={form.requestedService} set={(value) => setForm({ ...form, requestedService: value })} placeholder="Hydrafacial consultation" />
      <Field label="Preferred date or time" value={form.preferredTime} set={(value) => setForm({ ...form, preferredTime: value })} placeholder="Friday afternoon" />
      <label className="block text-sm font-medium">Internal notes<textarea rows={6} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Follow-up details for staff" className="mt-2 w-full rounded-xl border border-line px-4 py-3 outline-none" /></label>
      <button disabled={saving} onClick={() => save(form)} className="w-full rounded-full bg-brand px-5 py-3 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save lead'}</button>
      <Link
        href={`/dashboard/appointments?book=1&name=${encodeURIComponent(form.customerName || '')}&phone=${encodeURIComponent(lead.customerPhone)}&service=${encodeURIComponent(form.requestedService || '')}&leadId=${encodeURIComponent(lead.id)}${lead.conversationId ? `&conversationId=${encodeURIComponent(lead.conversationId)}` : ''}`}
        className="flex w-full items-center justify-center gap-2 rounded-full border border-[#c9ddd1] bg-brand-soft px-5 py-3 text-sm font-semibold text-brand"
      >
        Book appointment slot
      </Link>
      {lead.conversationId && <Link href={`/dashboard/conversations?conversation=${lead.conversationId}`} className="flex w-full items-center justify-center gap-2 rounded-full border border-line px-5 py-3 text-sm font-semibold"><MessageSquare size={16} />Open customer conversation</Link>}
    </div>
  </aside></div>
}

const metricTones = {
  green: 'bg-brand-soft text-[#24664e]',
  blue: 'bg-[#eaf0f6] text-[#456985]',
  gold: 'bg-[#f5f1df] text-[#7a6a2d]',
  coral: 'bg-[#f9eae5] text-[#a4513d]',
} as const

function MetricCard({ icon, label, value, detail, tone }: { icon: React.ReactNode; label: string; value: string | number; detail: string; tone: keyof typeof metricTones }) {
  return <div className="rounded-2xl border border-line p-4"><div className="flex items-center gap-2 text-xs font-medium text-muted"><span className={`grid h-8 w-8 place-items-center rounded-lg ${metricTones[tone]}`}>{icon}</span>{label}</div><p className="mt-3 text-3xl font-semibold">{value}</p><p className="mt-1 text-[11px] leading-5 text-subtle">{detail}</p></div>
}

function PipelineRow({ label, value, total, status }: { label: string; value: number; total: number; status: LeadStatus }) {
  const widths = total > 0 ? Math.round((value / total) * 100) : 0
  const colors: Record<LeadStatus, string> = { new: 'bg-[#d97757]', contacted: 'bg-[#a29645]', qualified: 'bg-[#5f82a0]', won: 'bg-[#3b7d60]', lost: 'bg-[#8a7b74]' }
  return <div><div className="mb-1.5 flex justify-between text-xs"><span className="text-[#596660]">{label}</span><span className="font-semibold">{value} <span className="font-normal text-subtle">({widths}%)</span></span></div><div className="h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${colors[status]}`} style={{ width: `${widths}%` }} /></div></div>
}

function Field({ label, value, set, placeholder }: { label: string; value: string; set: (value: string) => void; placeholder: string }) { return <label className="block text-sm font-medium">{label}<input value={value} onChange={(event) => set(event.target.value)} placeholder={placeholder} className="mt-2 w-full rounded-xl border border-line px-4 py-3 outline-none" /></label> }
function StatusBadge({ status }: { status: LeadStatus }) { const labels = Object.fromEntries(stages); const colors: Record<LeadStatus, string> = { new: 'bg-accent-soft text-[#9b523e]', contacted: 'bg-[#eef0e5] text-[#6f6e35]', qualified: 'bg-[#e6edf5] text-[#466683]', won: 'bg-[#e1efe7] text-[#2d694f]', lost: 'bg-[#eeeae8] text-[#766b66]' }; return <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${colors[status]}`}>{labels[status]}</span> }
function FilterTab({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) { return <button type="button" onClick={onClick} className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${active ? 'bg-brand text-white card-shadow' : 'bg-surface-subtle text-muted hover:bg-surface-subtle'}`}><span>{label}</span><span className={`grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/15 text-white' : 'bg-white text-[#52605a]'}`}>{count}</span></button> }
function EmptyState() { return <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 text-center card-shadow"><Target className="mx-auto text-brand" /><h1 className="page-title mt-5 text-4xl">Set up your business first</h1><Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-white">Open business setup</Link></div> }
