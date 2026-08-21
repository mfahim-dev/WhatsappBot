'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import api from '@/lib/api'
import type { AdminAuditLogItem } from '@shared/types'
import { peekQuery, queryOnce } from '@/lib/queryCache'

export default function AdminAuditLogPage() {
  const cachedLogs = peekQuery<AdminAuditLogItem[]>('admin:logs')
  const [logs, setLogs] = useState<AdminAuditLogItem[]>(cachedLogs || [])
  const [loading, setLoading] = useState(!cachedLogs)
  const load = useCallback(async (force = false) => {
    setLoading(true)
    try { const data = await queryOnce('admin:logs', async () => { const response: any = await api.get('/admin/logs?limit=100'); return (response.data || []) as AdminAuditLogItem[] }, 15_000, force); setLogs(data) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    void Promise.resolve().then(() => load())
  }, [load])

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="page-eyebrow">Operations</p><h1 className="page-title mt-2 text-4xl">Payment audit log</h1><p className="page-copy mt-2 text-sm">Permanent history of manual approvals and rejections.</p></div><button type="button" onClick={() => void load(true)} className="ui-button-secondary w-fit rounded-xl px-4 py-2 text-xs"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh</button></div>
    <div className="card-shadow overflow-x-auto rounded-2xl border border-line bg-white">{loading ? <p className="p-12 text-center text-sm text-muted">Loading audit log…</p> : logs.length === 0 ? <p className="p-12 text-center text-sm text-muted">No payment decisions recorded.</p> : <table className="w-full min-w-[760px] text-left text-xs"><thead className="border-b bg-surface-subtle text-muted"><tr><th className="p-4">Time</th><th className="p-4">Decision</th><th className="p-4">Administrator</th><th className="p-4">Invoice</th><th className="p-4">Details</th></tr></thead><tbody className="divide-y divide-line">{logs.map((log) => {
      const approved = log.action === 'verify_payment'
      const details = log.details || {}
      return <tr key={log.id}><td className="p-4">{new Date(log.createdAt).toLocaleString()}</td><td className="p-4"><span className={`inline-flex items-center gap-1 font-semibold ${approved ? 'text-green-700' : 'text-red-700'}`}>{approved ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{approved ? 'Approved' : 'Rejected'}</span></td><td className="p-4">{log.adminEmail}</td><td className="p-4 font-mono">{String(details.referenceId || log.targetId)}</td><td className="p-4"><p>PKR {Number(details.amount || 0).toLocaleString()} · {String(details.planId || '')}</p>{details.rejectionReason ? <p className="text-red-700">{String(details.rejectionReason)}</p> : null}</td></tr>
    })}</tbody></table>}</div>
  </div>
}
