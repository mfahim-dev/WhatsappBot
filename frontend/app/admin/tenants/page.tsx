'use client'

import { useEffect, useMemo, useState } from 'react'
import { Building2, CheckCircle2, Gauge, MessageCircle, Search, Settings2, XCircle } from 'lucide-react'
import api from '@/lib/api'
import Select from '@/components/ui/Select'
import type { AdminTenantItem } from '@shared/types'
import { peekQuery, queryOnce } from '@/lib/queryCache'

const planDefaults = { free: 100, pilot: 1000, growth: 3000 } as const
type PlanId = keyof typeof planDefaults

export default function AdminTenantsPage() {
  const cachedTenants = peekQuery<AdminTenantItem[]>('admin:tenants')
  const [tenants, setTenants] = useState<AdminTenantItem[]>(cachedTenants || [])
  const [loading, setLoading] = useState(!cachedTenants)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<AdminTenantItem | null>(null)
  const [planId, setPlanId] = useState<PlanId>('free')
  const [quota, setQuota] = useState(100)
  const [isActive, setIsActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = (force = false) => queryOnce('admin:tenants', async () => {
    const response: any = await api.get('/admin/tenants')
    return (response.data || []) as AdminTenantItem[]
  }, 15_000, force).then(setTenants).finally(() => setLoading(false))
  useEffect(() => { void load() }, [])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return tenants
    return tenants.filter((tenant) => [tenant.name, tenant.industry, tenant.user.fullName, tenant.user.email, tenant.whatsappPhoneNumber].some((value) => value?.toLowerCase().includes(term)))
  }, [search, tenants])

  const open = (tenant: AdminTenantItem) => {
    const nextPlan: PlanId = tenant.subscriptionStatus === 'active' && (tenant.subscriptionPlanId === 'pilot' || tenant.subscriptionPlanId === 'growth') ? tenant.subscriptionPlanId : 'free'
    setSelected(tenant)
    setPlanId(nextPlan)
    setQuota(tenant.monthlyMessageLimit)
    setIsActive(tenant.isActive)
    setError('')
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selected) return
    setSaving(true)
    setError('')
    try {
      await api.patch(`/admin/tenants/${selected.id}/plan`, { planId, monthlyMessageLimit: quota, isActive })
      setSelected(null)
      await load(true)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not update tenant')
    } finally { setSaving(false) }
  }

  return <div className="space-y-7">
    <div><p className="page-eyebrow">Tenant operations</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Tenants & quotas</h1><p className="page-copy mt-3 max-w-2xl text-sm">Inspect every business, control access, and apply explicit plan and monthly AI-reply limits. Every override is written to the audit trail.</p></div>
    <div className="grid gap-4 sm:grid-cols-3">
      <Metric icon={Building2} label="Registered tenants" value={tenants.length} />
      <Metric icon={CheckCircle2} label="Active paid tenants" value={tenants.filter((tenant) => tenant.subscriptionStatus === 'active' && tenant.isActive).length} />
      <Metric icon={MessageCircle} label="AI replies this cycle" value={tenants.reduce((sum, tenant) => sum + tenant.messagesUsedThisMonth, 0)} />
    </div>
    <section className="card-shadow overflow-hidden rounded-3xl border border-line bg-white">
      <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"><div><h2 className="font-semibold">All tenant accounts</h2><p className="text-xs text-muted">Usage and entitlement controls</p></div><label className="flex items-center gap-2 rounded-xl border border-line bg-surface-subtle px-3 py-2 sm:min-w-72"><Search size={15} className="text-muted" /><span className="sr-only">Search tenants</span><input value={search} onChange={(event) => setSearch(event.target.value)} className="w-full bg-transparent text-xs outline-none" placeholder="Business, owner, email…" /></label></div>
      {loading ? <p className="p-12 text-center text-sm text-muted">Loading tenants…</p> : filtered.length === 0 ? <p className="p-12 text-center text-sm text-muted">No matching tenants.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs"><thead className="bg-surface-subtle text-muted"><tr><th className="p-4">Tenant</th><th className="p-4">Plan</th><th className="p-4">Quota usage</th><th className="p-4">WhatsApp</th><th className="p-4">Access</th><th className="p-4 text-right">Control</th></tr></thead><tbody className="divide-y divide-line">{filtered.map((tenant) => {
        const percentage = Math.min(100, Math.round((tenant.messagesUsedThisMonth / Math.max(1, tenant.monthlyMessageLimit)) * 100))
        return <tr key={tenant.id} className="hover:bg-surface-subtle/50"><td className="p-4"><p className="font-semibold">{tenant.name}</p><p className="mt-0.5 text-[10px] text-muted">{tenant.user.fullName} · {tenant.user.email}</p></td><td className="p-4"><span className="rounded-full bg-brand-soft px-2.5 py-1 font-semibold capitalize text-brand">{tenant.subscriptionStatus === 'active' ? tenant.subscriptionPlanId || 'pilot' : 'free'}</span></td><td className="p-4"><div className="flex items-center justify-between gap-3"><span>{tenant.messagesUsedThisMonth.toLocaleString()} / {tenant.monthlyMessageLimit.toLocaleString()}</span><span className="text-muted">{percentage}%</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand" style={{ width: `${percentage}%` }} /></div></td><td className="p-4">{tenant.whatsappPhoneNumber || <span className="text-muted">Not connected</span>}</td><td className="p-4">{tenant.isActive ? <span className="inline-flex items-center gap-1 font-semibold text-green-700"><CheckCircle2 size={14} />Active</span> : <span className="inline-flex items-center gap-1 font-semibold text-red-700"><XCircle size={14} />Suspended</span>}</td><td className="p-4 text-right"><button type="button" onClick={() => open(tenant)} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 font-semibold hover:border-brand hover:text-brand"><Settings2 size={14} />Manage</button></td></tr>
      })}</tbody></table></div>}
    </section>
    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setSelected(null) }}><form onSubmit={save} className="w-full max-w-lg rounded-3xl bg-white p-7 shadow-2xl"><div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Gauge size={20} /></span><div><h2 className="text-xl font-bold">Manage {selected.name}</h2><p className="text-xs text-muted">Plan, quota, and platform access</p></div></div><div className="mt-6 grid gap-4 sm:grid-cols-2"><Select label="Tenant plan" value={planId} onChange={(value) => { const next = value as PlanId; setPlanId(next); setQuota(planDefaults[next]) }} options={[{ value: 'free', label: 'Free sandbox' }, { value: 'pilot', label: 'Managed Pilot' }, { value: 'growth', label: 'Growth' }]} /><label className="block text-sm font-medium">Monthly AI reply quota<input type="number" required min={0} max={1000000} value={quota} onChange={(event) => setQuota(Number(event.target.value))} className="ui-field mt-2" /></label></div><label className="mt-5 flex cursor-pointer items-center justify-between rounded-2xl border border-line p-4"><span><strong className="block text-sm">Platform access</strong><span className="text-xs text-muted">Suspend access without deleting tenant data</span></span><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} className="h-5 w-5 accent-brand" /></label>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setSelected(null)} className="ui-button-secondary">Cancel</button><button disabled={saving} className="ui-button-primary">{saving ? 'Saving…' : 'Save controls'}</button></div></form></div>}
  </div>
}

function Metric({ icon: Icon, label, value }: { icon: typeof Building2; label: string; value: number }) {
  return <section className="card-shadow rounded-2xl border border-line bg-white p-5"><div className="flex items-center justify-between text-muted"><span className="text-xs font-semibold uppercase tracking-wide">{label}</span><Icon size={17} /></div><p className="mt-3 text-2xl font-bold">{value.toLocaleString()}</p></section>
}
