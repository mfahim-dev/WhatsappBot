'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { CalendarClock, CheckCircle2, Download, MessageSquare, Search, Target, UserRound, XCircle } from 'lucide-react'
import api from '@/lib/api'
import type { Lead, LeadStats, LeadStatus } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { useInboxEvents } from '@/hooks/useInboxEvents'
const stages: Array<[LeadStatus, string]> = [['new', 'New'], ['contacted', 'Contacted'], ['qualified', 'Qualified'], ['won', 'Won'], ['lost', 'Lost']]
const emptyStats: LeadStats = { total: 0, open: 0, new: 0, contacted: 0, qualified: 0, won: 0, lost: 0 }

export default function LeadsPage() {
  const { businessId, business, loading: businessLoading } = useBusinessSelection()
  const [leads, setLeads] = useState<Lead[]>([])
  const [stats, setStats] = useState<LeadStats>(emptyStats)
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

  useEffect(() => { const timer = window.setTimeout(() => { if (businessId) loadLeads(businessId).finally(() => setLoading(false)); else if (!businessLoading) setLoading(false) }, 0); return () => window.clearTimeout(timer) }, [businessId, businessLoading, loadLeads])
  useInboxEvents(businessId, () => { void loadLeads(businessId) })

  useEffect(() => {
    if (!businessId) return
    const timer = window.setTimeout(() => loadLeads(businessId), 250)
    return () => window.clearTimeout(timer)
  }, [businessId, loadLeads])

  const updateLead = async (lead: Lead, changes: Partial<Lead>) => {
    setSaving(true)
    try {
      const response: any = await api.patch(`/conversations/leads/${lead.id}`, changes)
      const updated = response.data as Lead
      setSelected(updated)
      await loadLeads(businessId)
    } finally { setSaving(false) }
  }

  const exportCsv = async () => {
    if (!businessId) return
    const params = new URLSearchParams()
    if (status !== 'all') params.append('status', status)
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

  if (loading) return <div className="mx-auto max-w-6xl animate-pulse"><div className="h-12 w-52 rounded-xl bg-[#e1e5e1]" /><div className="mt-8 h-[580px] rounded-3xl bg-white" /></div>
  if (!businessId) return <EmptyState />

  return <div className="mx-auto max-w-6xl">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-[#73807a]">Sales and booking pipeline</p><h1 className="display-font mt-1 text-4xl sm:text-5xl">Customer leads</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#73807a]">Track every booking, quotation, order, or consultation request until it is won or closed.</p></div><div className="flex flex-wrap gap-2"><button onClick={() => void exportCsv()} className="inline-flex items-center justify-center gap-2 rounded-full border border-[#d1d8d3] bg-white px-5 py-3 text-sm font-semibold"><Download size={17} />Export CSV</button><Link href="/dashboard/conversations" className="inline-flex items-center justify-center gap-2 rounded-full border border-[#d1d8d3] bg-white px-5 py-3 text-sm font-semibold"><MessageSquare size={17} />Open inbox</Link></div></div>

    <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="All leads" value={stats.total} icon={<Target size={17} />} active={status === 'all'} onClick={() => setStatus('all')} />
      <Stat label="New" value={stats.new} icon={<UserRound size={17} />} active={status === 'new'} onClick={() => setStatus('new')} />
      <Stat label="Contacted" value={stats.contacted} icon={<MessageSquare size={17} />} active={status === 'contacted'} onClick={() => setStatus('contacted')} />
      <Stat label="Qualified" value={stats.qualified} icon={<CalendarClock size={17} />} active={status === 'qualified'} onClick={() => setStatus('qualified')} />
      <Stat label="Won" value={stats.won} icon={<CheckCircle2 size={17} />} active={status === 'won'} onClick={() => setStatus('won')} />
    </div>

    <section className="mt-5 overflow-hidden rounded-[1.7rem] border border-[#e0e4e0] bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-[#e7eae7] p-4 sm:flex-row sm:items-center sm:justify-between"><label className="flex max-w-md flex-1 items-center gap-2 rounded-xl bg-[#f4f5f2] px-3 py-3 text-[#87908c]"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone, service, or notes" className="w-full bg-transparent text-sm text-[#17201d] outline-none" /></label><button onClick={() => setStatus('lost')} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold ${status === 'lost' ? 'bg-[#f6e7e3] text-[#994b3b]' : 'text-[#7c8581] hover:bg-[#f6e7e3]'}`}><XCircle size={15} />Lost ({stats.lost})</button></div>
      {leads.length === 0 ? <div className="px-6 py-16 text-center"><Target className="mx-auto text-[#9bad9f]" /><h2 className="mt-4 text-xl font-semibold">No leads in this view</h2><p className="mt-2 text-sm text-[#7b8581]">Booking and sales intent from the Test Assistant or WhatsApp will appear here.</p></div> : <div className="divide-y divide-[#edf0ed]">{leads.map((lead) => <button key={lead.id} onClick={() => setSelected(lead)} className="grid w-full gap-3 px-5 py-5 text-left transition hover:bg-[#fafbf8] sm:grid-cols-[1.2fr_1fr_150px_110px] sm:items-center"><div><p className="font-semibold">{lead.customerName || `+${lead.customerPhone}`}</p><p className="mt-1 text-xs text-[#87908c]">+{lead.customerPhone}</p></div><div><p className="text-sm">{lead.requestedService || lead.notes || 'Service not captured yet'}</p><p className="mt-1 text-xs text-[#87908c]">{new Date(lead.updatedAt).toLocaleDateString()}</p></div><StatusBadge status={lead.status} /><span className="text-sm font-semibold text-[#315f4e]">View details</span></button>)}</div>}
    </section>

    {selected && <LeadPanel lead={selected} saving={saving} close={() => setSelected(null)} save={(changes) => updateLead(selected, changes)} />}
  </div>
}

function LeadPanel({ lead, saving, close, save }: { lead: Lead; saving: boolean; close: () => void; save: (changes: Partial<Lead>) => void }) {
  const [form, setForm] = useState({ customerName: lead.customerName || '', requestedService: lead.requestedService || '', preferredTime: lead.preferredTime || '', notes: lead.notes || '', status: lead.status })
  return <div className="fixed inset-0 z-40 flex justify-end bg-[#10251d]/35" onMouseDown={(event) => { if (event.currentTarget === event.target) close() }}><aside className="h-full w-full max-w-lg overflow-y-auto bg-[#f8f7f2] p-6 shadow-2xl sm:p-8"><div className="flex items-start justify-between"><div><p className="text-sm text-[#73807a]">Lead details</p><h2 className="display-font mt-1 text-3xl">{lead.customerName || `+${lead.customerPhone}`}</h2><p className="mt-2 text-sm text-[#73807a]">+{lead.customerPhone}</p></div><button onClick={close} aria-label="Close lead details" className="rounded-full bg-white p-2"><XCircle size={20} /></button></div>
    <div className="mt-7 space-y-5 rounded-3xl bg-white p-6 shadow-sm">
      <label className="block text-sm font-medium">Pipeline stage<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as LeadStatus })} className="mt-2 w-full rounded-xl border border-[#dce2dd] bg-white px-4 py-3 outline-none">{stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <Field label="Customer name" value={form.customerName} set={(value) => setForm({ ...form, customerName: value })} placeholder="Customer name" />
      <Field label="Requested service" value={form.requestedService} set={(value) => setForm({ ...form, requestedService: value })} placeholder="Hydrafacial consultation" />
      <Field label="Preferred date or time" value={form.preferredTime} set={(value) => setForm({ ...form, preferredTime: value })} placeholder="Friday afternoon" />
      <label className="block text-sm font-medium">Internal notes<textarea rows={6} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Follow-up details for staff" className="mt-2 w-full rounded-xl border border-[#dce2dd] px-4 py-3 outline-none" /></label>
      <button disabled={saving} onClick={() => save(form)} className="w-full rounded-full bg-[#174b3a] px-5 py-3 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save lead'}</button>
      {lead.conversationId && <Link href={`/dashboard/conversations?conversation=${lead.conversationId}`} className="flex w-full items-center justify-center gap-2 rounded-full border border-[#d2dad5] px-5 py-3 text-sm font-semibold"><MessageSquare size={16} />Open customer conversation</Link>}
    </div>
  </aside></div>
}

function Field({ label, value, set, placeholder }: { label: string; value: string; set: (value: string) => void; placeholder: string }) { return <label className="block text-sm font-medium">{label}<input value={value} onChange={(event) => set(event.target.value)} placeholder={placeholder} className="mt-2 w-full rounded-xl border border-[#dce2dd] px-4 py-3 outline-none" /></label> }
function StatusBadge({ status }: { status: LeadStatus }) { const labels = Object.fromEntries(stages); const colors: Record<LeadStatus, string> = { new: 'bg-[#f8ece7] text-[#9b523e]', contacted: 'bg-[#eef0e5] text-[#6f6e35]', qualified: 'bg-[#e6edf5] text-[#466683]', won: 'bg-[#e1efe7] text-[#2d694f]', lost: 'bg-[#eeeae8] text-[#766b66]' }; return <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${colors[status]}`}>{labels[status]}</span> }
function Stat({ label, value, icon, active, onClick }: { label: string; value: number; icon: React.ReactNode; active: boolean; onClick: () => void }) { return <button onClick={onClick} className={`rounded-2xl p-4 text-left transition ${active ? 'bg-[#174b3a] text-white' : 'bg-white shadow-sm'}`}><span className={`flex items-center gap-2 text-xs ${active ? 'text-[#bad3c7]' : 'text-[#78837e]'}`}>{icon}{label}</span><strong className="mt-3 block text-2xl">{value}</strong></button> }
function EmptyState() { return <div className="mx-auto max-w-2xl rounded-[2rem] bg-white p-10 text-center shadow-sm"><Target className="mx-auto text-[#174b3a]" /><h1 className="display-font mt-5 text-4xl">Set up your business first</h1><Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-[#174b3a] px-6 py-3 font-semibold text-white">Open business setup</Link></div> }
