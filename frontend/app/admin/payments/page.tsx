'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { CheckCircle2, Clock, Eye, FileCheck2, Search, ShieldCheck, XCircle } from 'lucide-react'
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
  const [fundsVerified, setFundsVerified] = useState(false)
  const [proofUrl, setProofUrl] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response: any = await api.get(view === 'pending' ? '/admin/payments/pending' : '/admin/payments')
      setPayments(response.data || [])
    } finally { setLoading(false) }
  }, [view])

  useEffect(() => {
    void Promise.resolve().then(() => load())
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
    setFundsVerified(false)
    setError('')
  }

  const viewProof = async (payment: AdminPaymentItem) => {
    setError('')
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'
      const response = await fetch(`${baseUrl}/admin/payments/${payment.id}/proof`, { credentials: 'include' })
      if (!response.ok) throw new Error('Receipt image is unavailable')
      if (proofUrl) URL.revokeObjectURL(proofUrl)
      setProofUrl(URL.createObjectURL(await response.blob()))
    } catch (err: any) { setError(err?.message || 'Could not open receipt image') }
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
        fundsVerified: action === 'approve' ? fundsVerified : undefined,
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
      <div><p className="page-eyebrow">Manual billing security</p><h1 className="page-title mt-2 text-4xl">Payment verification</h1><p className="page-copy mt-2 max-w-2xl text-sm">Review the sender, exact amount, payment time, transaction reference, and private receipt evidence—then independently confirm funds in your receiving account.</p></div>
      {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex rounded-xl bg-surface-subtle p-1 text-xs font-semibold"><button onClick={() => setView('pending')} className={`rounded-lg px-4 py-2 transition ${view === 'pending' ? 'bg-brand text-white shadow-sm' : 'text-muted hover:text-ink'}`}>Pending</button><button onClick={() => setView('all')} className={`rounded-lg px-4 py-2 transition ${view === 'all' ? 'bg-brand text-white shadow-sm' : 'text-muted hover:text-ink'}`}>All records</button></div>
        <label className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 sm:w-auto sm:min-w-72"><Search size={15} className="text-muted" /><span className="sr-only">Search payments</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Invoice, transaction, business…" className="min-w-0 w-full text-xs outline-none" /></label>
      </div>

      <div className="card-shadow overflow-x-auto rounded-2xl border border-line bg-white">
        {loading ? <p className="p-12 text-center text-sm text-muted">Loading payments…</p> : filtered.length === 0 ? <p className="p-12 text-center text-sm text-muted">No matching payments.</p> : (
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="border-b bg-surface-subtle text-muted"><tr><th className="p-4">Invoice</th><th className="p-4">Business</th><th className="p-4">Plan / amount</th><th className="p-4">Payment evidence</th><th className="p-4">Status</th><th className="p-4 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-line">{filtered.map((payment) => <tr key={payment.id}>
              <td className="p-4"><p className="font-mono font-bold">{payment.referenceId}</p><p className="text-[10px] text-muted">{new Date(payment.createdAt).toLocaleString()}</p></td>
              <td className="p-4"><p className="font-semibold">{payment.business?.name || 'Unknown'}</p><p className="text-[10px] text-muted">{payment.business?.user?.email}</p></td>
              <td className="p-4"><p className="font-semibold capitalize">{payment.planId}</p><p>PKR {payment.amount.toLocaleString()}</p></td>
              <td className="p-4">{payment.transactionRef ? <div><code className="rounded bg-surface-subtle px-2 py-1">{payment.transactionRef}</code><p className="mt-2 text-[10px] text-muted">{payment.payerName || 'Sender missing'} · {payment.paidAt ? new Date(payment.paidAt).toLocaleString() : 'time missing'}</p>{payment.hasPaymentProof && <button type="button" onClick={() => void viewProof(payment)} className="mt-2 inline-flex items-center gap-1 font-semibold text-brand"><Eye size={13} />View private receipt</button>}</div> : <span className="text-muted">Not submitted</span>}</td>
              <td className="p-4"><span className="inline-flex items-center gap-1 capitalize">{payment.status === 'pending' ? <Clock size={13} /> : payment.status === 'succeeded' ? <CheckCircle2 size={13} className="text-green-700" /> : <XCircle size={13} className="text-red-700" />}{payment.status}</span></td>
              <td className="p-4 text-right">{payment.status === 'pending' && <div className="flex justify-end gap-2"><button disabled={!payment.transactionRef || !payment.hasPaymentProof || !payment.payerName || !payment.paidAt || payment.paidAmount !== payment.amount} title={!payment.hasPaymentProof ? 'Waiting for complete payment evidence' : undefined} onClick={() => openReview(payment, 'approve')} className="rounded-lg bg-brand px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Review</button><button onClick={() => openReview(payment, 'reject')} className="rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700">Reject</button></div>}</td>
            </tr>)}</tbody>
          </table>
        )}
      </div>

      {selected && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setSelected(null) }}><form onSubmit={review} className="my-auto w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl"><div className="flex items-center gap-2"><ShieldCheck className="text-brand" size={21} /><h2 className="text-xl font-bold">{action === 'approve' ? 'Verify payment evidence' : 'Reject payment'}</h2></div><div className="mt-4 grid gap-3 rounded-2xl bg-surface-subtle p-4 text-sm sm:grid-cols-2"><p><span className="block text-[10px] uppercase text-muted">Business</span><strong>{selected.business?.name}</strong></p><p><span className="block text-[10px] uppercase text-muted">Invoice</span><strong>{selected.referenceId}</strong></p><p><span className="block text-[10px] uppercase text-muted">Exact amount</span><strong>PKR {selected.amount.toLocaleString()}</strong></p><p><span className="block text-[10px] uppercase text-muted">Reported paid amount</span><strong>PKR {(selected.paidAmount || 0).toLocaleString()}</strong></p><p><span className="block text-[10px] uppercase text-muted">Sender</span><strong>{selected.payerName || 'Missing'}</strong></p><p><span className="block text-[10px] uppercase text-muted">Paid at</span><strong>{selected.paidAt ? new Date(selected.paidAt).toLocaleString() : 'Missing'}</strong></p><p className="sm:col-span-2"><span className="block text-[10px] uppercase text-muted">Transaction reference</span><code>{selected.transactionRef || 'not submitted'}</code></p></div>{selected.hasPaymentProof && <button type="button" onClick={() => void viewProof(selected)} className="ui-button-secondary mt-4 w-full"><FileCheck2 size={16} />Open private receipt evidence</button>}{action === 'approve' ? <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-brand/25 bg-brand-soft p-4"><input type="checkbox" checked={fundsVerified} onChange={(event) => setFundsVerified(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" /><span className="text-sm"><strong className="block text-brand-dark">I independently found these funds</strong><span className="mt-1 block text-xs leading-5 text-muted">I checked the receiving bank/Raast account—not only this screenshot—and matched the transaction reference and exact amount.</span></span></label> : <label className="mt-4 block text-xs font-semibold">Reason<textarea required value={reason} onChange={(event) => setReason(event.target.value)} className="ui-field mt-1.5 min-h-24 text-sm font-normal" /></label>}{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" disabled={submitting} onClick={() => setSelected(null)} className="ui-button-secondary rounded-xl px-4 py-2 text-sm">Cancel</button><button type="submit" disabled={submitting || (action === 'approve' && (!selected.transactionRef || !selected.hasPaymentProof || !fundsVerified))} className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${action === 'approve' ? 'bg-brand' : 'bg-red-700'} disabled:opacity-50`}>{submitting ? 'Saving…' : action === 'approve' ? 'Verify funds and activate' : 'Reject payment'}</button></div></form></div>}
      {proofUrl && <div className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-4" onClick={() => { URL.revokeObjectURL(proofUrl); setProofUrl('') }}><div className="max-h-[90vh] max-w-3xl overflow-auto rounded-2xl bg-white p-3" onClick={(event) => event.stopPropagation()}><Image unoptimized width={1200} height={900} src={proofUrl} alt="Private payment receipt evidence" className="max-h-[80vh] h-auto w-auto rounded-xl object-contain" /><button type="button" onClick={() => { URL.revokeObjectURL(proofUrl); setProofUrl('') }} className="ui-button-secondary mt-3 w-full">Close receipt</button></div></div>}
    </div>
  )
}
