'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, CheckCircle2, Clock, CreditCard, MessageCircle, Receipt, ShieldCheck, Sparkles, Zap } from 'lucide-react'
import api from '@/lib/api'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import type { BillingInfo, Payment } from '@shared/types'

type PlanId = 'pilot' | 'growth'

interface ActivationResult {
  payment: Payment
  paymentDetails: NonNullable<BillingInfo['manualPaymentDetails']>
  message: string
}

const plans = {
  pilot: { name: 'Managed Pilot', amount: 12000, limit: 1000, description: 'One business with guided WhatsApp setup.' },
  growth: { name: 'Growth', amount: 25000, limit: 3000, description: 'Higher monthly volume for a busy business.' },
} as const

export default function BillingPage() {
  const { businessId } = useBusinessSelection()
  const [billing, setBilling] = useState<BillingInfo | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('pilot')
  const [paymentMethod, setPaymentMethod] = useState<'raast' | 'bank_transfer'>('raast')
  const [notes, setNotes] = useState('')
  const [activationOpen, setActivationOpen] = useState(false)
  const [activation, setActivation] = useState<ActivationResult | null>(null)
  const [transactionPayment, setTransactionPayment] = useState<Payment | null>(null)
  const [transactionRef, setTransactionRef] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    if (!businessId) return
    const [billingResponse, paymentsResponse]: any[] = await Promise.all([
      api.get(`/billing/${businessId}/info`),
      api.get(`/billing/${businessId}/payments`),
    ])
    setBilling(billingResponse.data)
    setPayments(paymentsResponse.data || [])
  }, [businessId])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const pending = useMemo(() => payments.find((payment) => payment.status === 'pending'), [payments])
  const used = billing?.usage.messagesUsedThisMonth || 0
  const limit = billing?.usage.monthlyMessageLimit || 100
  const percentage = Math.min(100, Math.round((used / Math.max(1, limit)) * 100))
  const isActive = billing?.subscription.status === 'active'

  const requestActivation = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!businessId) return
    setSubmitting(true)
    setError('')
    try {
      const response: any = await api.post(`/billing/${businessId}/request-activation`, { plan: selectedPlan, paymentMethod, notes })
      setActivation(response.data)
      setActivationOpen(false)
      setNotice('Payment request created. Transfer the exact amount and submit your transaction reference.')
      await load()
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not create payment request')
    } finally { setSubmitting(false) }
  }

  const submitTransaction = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!businessId || !transactionPayment) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/billing/${businessId}/submit-transaction`, { paymentId: transactionPayment.id, transactionRef })
      setTransactionPayment(null)
      setTransactionRef('')
      setNotice('Transaction reference submitted. Activation will happen after manual verification.')
      await load()
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not submit transaction reference')
    } finally { setSubmitting(false) }
  }

  const instructions = activation?.paymentDetails || billing?.manualPaymentDetails

  return <div className="mx-auto max-w-5xl space-y-8">
    <div><p className="text-xs font-semibold uppercase tracking-widest text-[#73807a]">Plan and usage</p><h1 className="mt-1 text-4xl font-bold">Manual pilot billing</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#6d7873]">No card or payment gateway is required. Pay through your bank or Raast, submit the transaction reference, and the website owner will verify it manually.</p></div>
    {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

    <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
      <section className="rounded-3xl border border-[#e0e4e0] bg-white p-7"><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs font-semibold uppercase text-[#73807a]"><MessageCircle size={15} />Monthly AI replies</span><span className="rounded-full bg-[#edf5f0] px-3 py-1 text-xs font-semibold text-[#174b3a]">{isActive ? 'Active' : 'Free sandbox'}</span></div><p className="mt-5 text-4xl font-bold">{used} <span className="text-sm font-normal text-[#89928e]">/ {limit}</span></p><div className="mt-4 h-3 overflow-hidden rounded-full bg-[#edf1ee]"><div className="h-full rounded-full bg-[#174b3a]" style={{ width: `${Math.max(3, percentage)}%` }} /></div><p className="mt-3 text-xs text-[#73807a]">{Math.max(0, limit - used)} automated replies remaining. Manual staff replies remain free.</p></section>
      <section className="rounded-3xl bg-[#0d2820] p-7 text-white"><ShieldCheck size={22} className="text-[#96dfb9]" /><h2 className="mt-4 text-xl font-bold">{isActive ? `${billing?.subscription.planId || 'Pilot'} plan` : 'Safe free testing'}</h2><p className="mt-2 text-xs leading-5 text-[#b8d4c9]">{isActive ? 'Your paid quota is active. The owner can confirm renewal payments through the same manual process.' : 'Build and test in the simulator before paying for live WhatsApp activation.'}</p></section>
    </div>

    <section><h2 className="text-2xl font-bold">Choose a live plan</h2><div className="mt-4 grid gap-5 md:grid-cols-2">{(Object.entries(plans) as [PlanId, typeof plans[PlanId]][]).map(([id, plan]) => <article key={id} className={`rounded-3xl border p-7 ${id === 'pilot' ? 'border-[#174b3a] bg-[#174b3a] text-white' : 'border-[#e0e4e0] bg-white'}`}><div className="flex items-center justify-between"><span className={`grid h-10 w-10 place-items-center rounded-xl ${id === 'pilot' ? 'bg-white/10 text-[#96dfb9]' : 'bg-[#edf5f0] text-[#174b3a]'}`}>{id === 'pilot' ? <Sparkles size={19} /> : <Zap size={19} />}</span><span className="text-xs font-semibold uppercase">{id === 'pilot' ? 'Recommended' : 'Higher volume'}</span></div><h3 className="mt-4 text-xl font-bold">{plan.name}</h3><p className={`mt-1 text-xs ${id === 'pilot' ? 'text-[#b8d4c9]' : 'text-[#73807a]'}`}>{plan.description}</p><p className="mt-4 text-3xl font-bold">PKR {plan.amount.toLocaleString()} <span className="text-xs font-normal">/ month</span></p><ul className="mt-5 space-y-2 text-xs"><li className="flex gap-2"><Check size={14} />{plan.limit.toLocaleString()} AI replies per month</li><li className="flex gap-2"><Check size={14} />Manual Meta and WhatsApp setup</li><li className="flex gap-2"><Check size={14} />Inbox, leads and human takeover</li></ul><button type="button" disabled={Boolean(pending)} onClick={() => { setSelectedPlan(id); setActivationOpen(true); setError('') }} className={`mt-7 w-full rounded-full py-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${id === 'pilot' ? 'bg-white text-[#174b3a]' : 'bg-[#174b3a] text-white'}`}>{pending ? 'Payment already pending' : `Select ${plan.name}`}</button></article>)}</div></section>

    {pending && instructions && <section className="rounded-3xl border border-amber-200 bg-amber-50 p-6"><div className="flex gap-3"><Clock className="shrink-0 text-amber-700" size={21} /><div className="w-full"><h2 className="font-bold text-amber-900">Pending invoice {pending.referenceId}</h2><p className="mt-1 text-xs text-amber-800">Transfer exactly PKR {pending.amount.toLocaleString()}, using the invoice reference where possible.</p><dl className="mt-4 grid gap-3 rounded-2xl bg-white p-4 text-xs sm:grid-cols-3"><div><dt className="text-[#73807a]">Account title</dt><dd className="mt-1 font-semibold">{instructions.accountTitle}</dd></div><div><dt className="text-[#73807a]">Bank</dt><dd className="mt-1 font-semibold">{instructions.bank}</dd></div><div><dt className="text-[#73807a]">Raast ID</dt><dd className="mt-1 font-mono font-semibold">{instructions.raastId}</dd></div></dl>{pending.transactionRef ? <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-green-800"><CheckCircle2 size={17} />Submitted reference: <code>{pending.transactionRef}</code>. Waiting for owner verification.</p> : <button type="button" onClick={() => { setTransactionPayment(pending); setError('') }} className="mt-4 rounded-full bg-amber-800 px-5 py-2.5 text-xs font-semibold text-white">Submit transaction reference</button>}</div></div></section>}

    <section className="rounded-3xl border border-[#e0e4e0] bg-white p-6"><div className="flex items-center gap-2"><Receipt size={18} className="text-[#174b3a]" /><h2 className="font-bold">Payment history</h2></div>{payments.length === 0 ? <p className="py-8 text-center text-sm text-[#73807a]">No payment requests yet.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="border-b text-[#73807a]"><tr><th className="py-3">Invoice</th><th>Plan</th><th>Amount</th><th>Transaction</th><th>Status</th></tr></thead><tbody className="divide-y divide-[#edf0ed]">{payments.map((payment) => <tr key={payment.id}><td className="py-3 font-mono font-bold">{payment.referenceId}</td><td className="capitalize">{payment.planId}</td><td>PKR {payment.amount.toLocaleString()}</td><td className="font-mono">{payment.transactionRef || '—'}</td><td className="capitalize">{payment.status}{payment.rejectionReason ? <p className="text-[10px] text-red-700">{payment.rejectionReason}</p> : null}</td></tr>)}</tbody></table></div>}</section>

    {activationOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setActivationOpen(false) }}><form onSubmit={requestActivation} className="w-full max-w-lg rounded-3xl bg-white p-7"><CreditCard size={22} className="text-[#174b3a]" /><h2 className="mt-3 text-2xl font-bold">Request {plans[selectedPlan].name}</h2><p className="mt-1 text-sm text-[#73807a]">PKR {plans[selectedPlan].amount.toLocaleString()} per month</p><label className="mt-5 block text-xs font-semibold">Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as 'raast' | 'bank_transfer')} className="mt-1.5 w-full rounded-xl border p-3 text-sm font-normal"><option value="raast">Raast transfer</option><option value="bank_transfer">Bank transfer</option></select></label><label className="mt-4 block text-xs font-semibold">Optional note<textarea maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1.5 min-h-20 w-full rounded-xl border p-3 text-sm font-normal" placeholder="Contact details or setup note" /></label>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setActivationOpen(false)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button><button disabled={submitting} className="rounded-xl bg-[#174b3a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Creating…' : 'Create payment request'}</button></div></form></div>}

    {transactionPayment && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setTransactionPayment(null) }}><form onSubmit={submitTransaction} className="w-full max-w-md rounded-3xl bg-white p-7"><h2 className="text-xl font-bold">Submit transaction reference</h2><p className="mt-1 text-xs text-[#73807a]">Invoice {transactionPayment.referenceId} · PKR {transactionPayment.amount.toLocaleString()}</p><label className="mt-5 block text-xs font-semibold">Bank or Raast transaction ID<input required minLength={4} maxLength={100} value={transactionRef} onChange={(event) => setTransactionRef(event.target.value)} className="mt-1.5 w-full rounded-xl border p-3 font-mono text-sm font-normal" placeholder="e.g. RAAST-123456" /></label>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setTransactionPayment(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button><button disabled={submitting} className="rounded-xl bg-[#174b3a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit reference'}</button></div></form></div>}
  </div>
}
