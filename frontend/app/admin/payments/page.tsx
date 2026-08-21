'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock, Search, XCircle } from 'lucide-react'
import api from '@/lib/api'
import type { AdminPaymentItem } from '@shared/types'

type ReviewAction = 'approve' | 'reject'

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<AdminPaymentItem[]>([])
  const [view, setView] = useState<'pending' | 'all'>('pending')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<AdminPaymentItem | null>(null)
  const [action, setAction] = useState<ReviewAction>('approve')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response: any = await api.get(view === 'pending' ? '/admin/payments/pending' : '/admin/payments')
      setPayments(response.data || [])
    } finally { setLoading(false) }
  }, [view])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return payments
    return payments.filter((payment) => [payment.referenceId, payment.transactionRef, payment.business?.name, payment.business?.user?.email].some((value) => value?.toLowerCase().includes(term)))
  }, [payments, search])

  const openReview = (payment: AdminPaymentItem, nextAction: ReviewAction) => {
    setSelected(payment)
    setAction(nextAction)
    setReason('')
    setError('')
  }

  const review = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selected) return
    setSubmitting(true)
    setError('')
    try {
      await api.patch(`/admin/payments/${selected.id}/verify`, {
        status: action === 'approve' ? 'succeeded' : 'rejected',
        rejectionReason: action === 'reject' ? reason.trim() : undefined,
      })
      setNotice(action === 'approve' ? `${selected.business?.name || 'Business'} activated successfully.` : 'Payment rejected and recorded.')
      setSelected(null)
      await load()
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not review payment')
    } finally { setSubmitting(false) }
  }

  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-bold">Payment verification</h1><p className="mt-1 text-sm text-[#73807a]">Compare the submitted transaction reference with your bank or Raast history before approving.</p></div>
      {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex rounded-xl bg-[#e8ede9] p-1 text-xs font-semibold"><button onClick={() => setView('pending')} className={`rounded-lg px-4 py-2 ${view === 'pending' ? 'bg-[#0d2820] text-white' : ''}`}>Pending</button><button onClick={() => setView('all')} className={`rounded-lg px-4 py-2 ${view === 'all' ? 'bg-[#0d2820] text-white' : ''}`}>All records</button></div>
        <label className="flex min-w-72 items-center gap-2 rounded-xl border bg-white px-3 py-2"><Search size={15} className="text-[#73807a]" /><span className="sr-only">Search payments</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Invoice, transaction, business…" className="w-full text-xs outline-none" /></label>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#e0e4e0] bg-white">
        {loading ? <p className="p-12 text-center text-sm text-[#73807a]">Loading payments…</p> : filtered.length === 0 ? <p className="p-12 text-center text-sm text-[#73807a]">No matching payments.</p> : (
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="border-b bg-[#fafbf9] text-[#73807a]"><tr><th className="p-4">Invoice</th><th className="p-4">Business</th><th className="p-4">Plan / amount</th><th className="p-4">Transaction reference</th><th className="p-4">Status</th><th className="p-4 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-[#edf0ed]">{filtered.map((payment) => <tr key={payment.id}>
              <td className="p-4"><p className="font-mono font-bold">{payment.referenceId}</p><p className="text-[10px] text-[#73807a]">{new Date(payment.createdAt).toLocaleString()}</p></td>
              <td className="p-4"><p className="font-semibold">{payment.business?.name || 'Unknown'}</p><p className="text-[10px] text-[#73807a]">{payment.business?.user?.email}</p></td>
              <td className="p-4"><p className="font-semibold capitalize">{payment.planId}</p><p>PKR {payment.amount.toLocaleString()}</p></td>
              <td className="p-4"><code className="rounded bg-[#f2f4f2] px-2 py-1">{payment.transactionRef || 'Not submitted'}</code></td>
              <td className="p-4"><span className="inline-flex items-center gap-1 capitalize">{payment.status === 'pending' ? <Clock size={13} /> : payment.status === 'succeeded' ? <CheckCircle2 size={13} className="text-green-700" /> : <XCircle size={13} className="text-red-700" />}{payment.status}</span></td>
              <td className="p-4 text-right">{payment.status === 'pending' && <div className="flex justify-end gap-2"><button disabled={!payment.transactionRef} title={!payment.transactionRef ? 'Waiting for transaction reference' : undefined} onClick={() => openReview(payment, 'approve')} className="rounded-lg bg-[#174b3a] px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Approve</button><button onClick={() => openReview(payment, 'reject')} className="rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700">Reject</button></div>}</td>
            </tr>)}</tbody>
          </table>
        )}
      </div>

      {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setSelected(null) }}><form onSubmit={review} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"><h2 className="text-xl font-bold">{action === 'approve' ? 'Confirm received payment' : 'Reject payment'}</h2><div className="mt-4 rounded-xl bg-[#f4f6f4] p-4 text-sm"><p><strong>{selected.business?.name}</strong></p><p>PKR {selected.amount.toLocaleString()} · {selected.planId}</p><p className="mt-2 font-mono text-xs">Transaction: {selected.transactionRef || 'not submitted'}</p></div>{action === 'approve' ? <p className="mt-4 text-sm text-[#56635e]">Only continue after you have found this exact reference and amount in your own account.</p> : <label className="mt-4 block text-xs font-semibold">Reason<textarea required value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1.5 min-h-24 w-full rounded-xl border p-3 text-sm font-normal" /></label>}{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" disabled={submitting} onClick={() => setSelected(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button><button type="submit" disabled={submitting || (action === 'approve' && !selected.transactionRef)} className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${action === 'approve' ? 'bg-[#174b3a]' : 'bg-red-700'} disabled:opacity-50`}>{submitting ? 'Saving…' : action === 'approve' ? 'Confirm and activate' : 'Reject payment'}</button></div></form></div>}
    </div>
  )
}
