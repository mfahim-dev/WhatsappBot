'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import api from '@/lib/api'
import type { AdminAuditLogItem } from '@shared/types'

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([])
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setLoading(true)
    try { const response: any = await api.get('/admin/logs?limit=100'); setLogs(response.data || []) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  return <div className="space-y-6">
    <div className="flex items-end justify-between"><div><h1 className="text-3xl font-bold">Payment audit log</h1><p className="mt-1 text-sm text-[#73807a]">Permanent history of manual approvals and rejections.</p></div><button type="button" onClick={() => void load()} className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-xs font-semibold"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh</button></div>
    <div className="overflow-x-auto rounded-2xl border border-[#e0e4e0] bg-white">{loading ? <p className="p-12 text-center text-sm text-[#73807a]">Loading audit log…</p> : logs.length === 0 ? <p className="p-12 text-center text-sm text-[#73807a]">No payment decisions recorded.</p> : <table className="w-full min-w-[760px] text-left text-xs"><thead className="border-b bg-[#fafbf9] text-[#73807a]"><tr><th className="p-4">Time</th><th className="p-4">Decision</th><th className="p-4">Administrator</th><th className="p-4">Invoice</th><th className="p-4">Details</th></tr></thead><tbody className="divide-y divide-[#edf0ed]">{logs.map((log) => {
      const approved = log.action === 'verify_payment'
      const details = log.details || {}
      return <tr key={log.id}><td className="p-4">{new Date(log.createdAt).toLocaleString()}</td><td className="p-4"><span className={`inline-flex items-center gap-1 font-semibold ${approved ? 'text-green-700' : 'text-red-700'}`}>{approved ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{approved ? 'Approved' : 'Rejected'}</span></td><td className="p-4">{log.adminEmail}</td><td className="p-4 font-mono">{String(details.referenceId || log.targetId)}</td><td className="p-4"><p>PKR {Number(details.amount || 0).toLocaleString()} · {String(details.planId || '')}</p>{details.rejectionReason ? <p className="text-red-700">{String(details.rejectionReason)}</p> : null}</td></tr>
    })}</tbody></table>}</div>
  </div>
}
