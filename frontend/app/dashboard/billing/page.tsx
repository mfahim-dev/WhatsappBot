'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, CheckCircle2, Clock, CreditCard, FileImage, Globe, MessageCircle, Receipt, ShieldCheck, Sparkles, Upload, Zap } from 'lucide-react'
import api from '@/lib/api'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import type { BillingInfo, PaddlePlanOption, Payment } from '@shared/types'
import DateTimePicker from '@/components/ui/DateTimePicker'
import { peekQuery, queryOnce } from '@/lib/queryCache'

type PlanId = 'pilot' | 'growth'
type BillingRegion = 'pkr' | 'usd'

interface ActivationResult {
  payment: Payment
  paymentDetails: NonNullable<BillingInfo['manualPaymentDetails']>
  message: string
}

const plans = {
  pilot: { name: 'Managed Pilot', amount: 12000, limit: 1000, description: 'One business with guided WhatsApp setup.' },
  growth: { name: 'Growth', amount: 25000, limit: 3000, description: 'Higher monthly volume for a busy business.' },
} as const

const fallbackUsdPlans: PaddlePlanOption[] = [
  { id: 'starter_usd', name: 'Global Starter', amountUsd: 49, monthlyMessageLimit: 2500, description: 'Appointments or COD automation for growing clinics & stores.', configured: false },
  { id: 'growth_usd', name: 'Global Growth', amountUsd: 89, monthlyMessageLimit: 7500, description: 'Higher monthly volume with automated reminders & store sync.', configured: false },
  { id: 'scale_usd', name: 'Global Scale', amountUsd: 129, monthlyMessageLimit: 20000, description: 'High-volume multi-branch automation for international teams.', configured: false },
]

export default function BillingPage() {
  const { businessId } = useBusinessSelection()
  const [billing, setBilling] = useState<BillingInfo | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [billingRegion, setBillingRegion] = useState<BillingRegion>('pkr')
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('pilot')
  const [paymentMethod, setPaymentMethod] = useState<'raast' | 'bank_transfer'>('raast')
  const [notes, setNotes] = useState('')
  const [activationOpen, setActivationOpen] = useState(false)
  const [activation, setActivation] = useState<ActivationResult | null>(null)
  const [transactionPayment, setTransactionPayment] = useState<Payment | null>(null)
  const [transactionRef, setTransactionRef] = useState('')
  const [payerName, setPayerName] = useState('')
  const [paidAt, setPaidAt] = useState('')
  const [paidAmount, setPaidAmount] = useState('')
  const [receipt, setReceipt] = useState<{ data: string; name: string; type: string } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [paddleLoadingPlan, setPaddleLoadingPlan] = useState<string>('')

  const load = useCallback(async (force = false) => {
    if (!businessId) return
    const key = `billing:${businessId}`
    const cached = peekQuery<{ billing: BillingInfo; payments: Payment[] }>(key)
    if (cached) { setBilling(cached.billing); setPayments(cached.payments) }
    const data = await queryOnce(key, async () => {
      const [billingResponse, paymentsResponse]: any[] = await Promise.all([
        api.get(`/billing/${businessId}/info`),
        api.get(`/billing/${businessId}/payments`),
      ])
      return { billing: billingResponse.data as BillingInfo, payments: (paymentsResponse.data || []) as Payment[] }
    }, 15_000, force)
    setBilling(data.billing)
    setPayments(data.payments)
  }, [businessId])

  useEffect(() => {
    void Promise.resolve().then(() => load())
  }, [load])

  const pending = useMemo(() => payments.find((payment) => payment.status === 'pending'), [payments])
  const used = billing?.usage.messagesUsedThisMonth || 0
  const limit = billing?.usage.monthlyMessageLimit || 100
  const percentage = Math.min(100, Math.round((used / Math.max(1, limit)) * 100))
  const isActive = billing?.subscription.status === 'active'
  const usdPlans = billing?.paddle?.plans?.length ? billing.paddle.plans : fallbackUsdPlans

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
      await load(true)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not create payment request')
    } finally { setSubmitting(false) }
  }

  const startPaddleCheckout = async (planId: PaddlePlanOption['id']) => {
    if (!businessId || paddleLoadingPlan) return
    setPaddleLoadingPlan(planId)
    setError('')
    setNotice('')
    try {
      const response: any = await api.post(`/billing/${businessId}/paddle/checkout`, { planId })
      const url = response.data?.checkoutUrl
      if (url) {
        window.location.assign(url)
      } else {
        setNotice(`Paddle transaction ${response.data?.transactionId} created. Complete checkout in Paddle.`)
      }
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Paddle USD checkout is not configured yet on this server.')
    } finally {
      setPaddleLoadingPlan('')
    }
  }

  const submitTransaction = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!businessId || !transactionPayment) return
    setSubmitting(true)
    setError('')
    try {
      if (!paidAt) throw new Error('Choose the payment date and time')
      if (!receipt) throw new Error('Upload the payment receipt screenshot')
      await api.post(`/billing/${businessId}/submit-transaction`, {
        paymentId: transactionPayment.id,
        transactionRef,
        payerName,
        paidAt: new Date(paidAt).toISOString(),
        paidAmount: Number(paidAmount),
        proofData: receipt.data,
        proofFileName: receipt.name,
        proofMimeType: receipt.type,
      })
      setTransactionPayment(null)
      setTransactionRef('')
      setPayerName('')
      setPaidAt('')
      setPaidAmount('')
      setReceipt(null)
      setNotice('Payment evidence submitted. Activation will happen only after the owner verifies the funds.')
      await load(true)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not submit transaction reference')
    } finally { setSubmitting(false) }
  }

  const chooseReceipt = (file?: File) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Receipt must be a JPG, PNG, or WebP image'); return }
    if (file.size > 1_500_000) { setError('Receipt image must be smaller than 1.5 MB'); return }
    const reader = new FileReader()
    reader.onload = () => { setReceipt({ data: String(reader.result), name: file.name, type: file.type }); setError('') }
    reader.onerror = () => setError('Could not read this receipt image')
    reader.readAsDataURL(file)
  }

  const instructions = activation?.paymentDetails || billing?.manualPaymentDetails
  const pendingMethod = pending?.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'raast'

  return <div className="mx-auto max-w-5xl space-y-8">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="page-eyebrow">Plan and usage</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Billing & plans</h1><p className="page-copy mt-3 max-w-2xl text-sm">Pay locally in Pakistan via Raast or Bank Transfer, or subscribe globally in USD with card via Paddle.</p></div>
      <div className="flex w-fit rounded-full border border-line bg-white p-1 card-shadow">
        <button type="button" onClick={() => { setBillingRegion('pkr'); setError('') }} className={`rounded-full px-4 py-2 text-xs font-semibold transition ${billingRegion === 'pkr' ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}>Pakistan (PKR · Raast)</button>
        <button type="button" onClick={() => { setBillingRegion('usd'); setError('') }} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${billingRegion === 'usd' ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}><Globe size={13} />Global (USD · Paddle)</button>
      </div>
    </div>
    {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
    {error && !activationOpen && !transactionPayment && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

    <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
      <section className="rounded-3xl border border-line bg-white p-7"><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs font-semibold uppercase text-muted"><MessageCircle size={15} />Monthly AI replies</span><span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">{isActive ? 'Active' : 'Free sandbox'}</span></div><p className="mt-5 text-4xl font-bold">{used} <span className="text-sm font-normal text-subtle">/ {limit}</span></p><div className="mt-4 h-3 overflow-hidden rounded-full bg-surface-subtle"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(3, percentage)}%` }} /></div><p className="mt-3 text-xs text-muted">{Math.max(0, limit - used)} automated replies remaining. Manual staff replies remain free.</p></section>
      <section className="rounded-3xl bg-brand-deep p-7 text-white"><ShieldCheck size={22} className="text-brand-soft" /><h2 className="mt-4 text-xl font-bold">{isActive ? `${(billing?.subscription.planId || 'Pilot').replace('_', ' ')} plan` : 'Safe free testing'}</h2><p className="mt-2 text-xs leading-5 text-brand-soft">{isActive ? `Active via ${billing?.subscription.billingProvider === 'paddle_usd' ? 'Paddle (USD)' : 'Manual Pilot (PKR)'}.` : 'Build and test in the simulator before paying for live WhatsApp activation.'}</p></section>
    </div>

    {billingRegion === 'pkr' ? (
      <section><h2 className="text-2xl font-bold">Choose a live plan</h2><div className="mt-4 grid gap-5 md:grid-cols-2">{(Object.entries(plans) as [PlanId, typeof plans[PlanId]][]).map(([id, plan]) => <article key={id} className={`rounded-3xl border p-7 ${id === 'pilot' ? 'border-brand bg-brand text-white' : 'border-line bg-white'}`}><div className="flex items-center justify-between"><span className={`grid h-10 w-10 place-items-center rounded-xl ${id === 'pilot' ? 'bg-white/10 text-brand-soft' : 'bg-brand-soft text-brand'}`}>{id === 'pilot' ? <Sparkles size={19} /> : <Zap size={19} />}</span><span className="text-xs font-semibold uppercase">{id === 'pilot' ? 'Recommended' : 'Higher volume'}</span></div><h3 className="mt-4 text-xl font-bold">{plan.name}</h3><p className={`mt-1 text-xs ${id === 'pilot' ? 'text-brand-soft' : 'text-muted'}`}>{plan.description}</p><p className="mt-4 text-3xl font-bold">PKR {plan.amount.toLocaleString()} <span className="text-xs font-normal">/ month</span></p><ul className="mt-5 space-y-2 text-xs"><li className="flex gap-2"><Check size={14} />{plan.limit.toLocaleString()} AI replies per month</li><li className="flex gap-2"><Check size={14} />Appointment slots, reminders & COD workflows</li><li className="flex gap-2"><Check size={14} />Inbox, leads and human takeover</li></ul><button type="button" disabled={Boolean(pending)} onClick={() => { setSelectedPlan(id); setActivationOpen(true); setError('') }} className={`mt-7 w-full rounded-full py-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${id === 'pilot' ? 'bg-white text-brand' : 'bg-brand text-white'}`}>{pending ? 'Payment already pending' : `Select ${plan.name}`}</button></article>)}</div></section>
    ) : (
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold">Global USD plans (Paddle)</h2>
            <p className="mt-1 text-xs text-muted">Instant self-serve card checkout with automated invoicing for UAE, UK, US, and global businesses.</p>
          </div>
          <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
            {billing?.paddle?.enabled ? `Paddle ${billing.paddle.environment} ready` : 'Configure PADDLE_API_KEY to activate'}
          </span>
        </div>
        <div className="mt-4 grid gap-5 md:grid-cols-3">
          {usdPlans.map((plan) => {
            const highlight = plan.id === 'growth_usd'
            return (
              <article key={plan.id} className={`rounded-3xl border p-6 ${highlight ? 'border-brand bg-brand text-white' : 'border-line bg-white'}`}>
                <div className="flex items-center justify-between">
                  <span className={`grid h-10 w-10 place-items-center rounded-xl ${highlight ? 'bg-white/10 text-brand-soft' : 'bg-brand-soft text-brand'}`}>
                    {highlight ? <Sparkles size={18} /> : <Globe size={18} />}
                  </span>
                  <span className="text-[11px] font-semibold uppercase">{highlight ? 'Most popular' : 'USD SaaS'}</span>
                </div>
                <h3 className="mt-4 text-xl font-bold">{plan.name}</h3>
                <p className={`mt-1 text-xs ${highlight ? 'text-brand-soft' : 'text-muted'}`}>{plan.description}</p>
                <p className="mt-4 text-3xl font-bold">${plan.amountUsd} <span className="text-xs font-normal">/ month</span></p>
                <ul className="mt-5 space-y-2 text-xs">
                  <li className="flex gap-2"><Check size={14} />{plan.monthlyMessageLimit.toLocaleString()} AI replies / month</li>
                  <li className="flex gap-2"><Check size={14} />Appointment slots & COD confirmation</li>
                  <li className="flex gap-2"><Check size={14} />Self-serve Meta Embedded Signup</li>
                </ul>
                <button
                  type="button"
                  disabled={paddleLoadingPlan === plan.id}
                  onClick={() => void startPaddleCheckout(plan.id)}
                  className={`mt-7 w-full rounded-full py-3 text-xs font-bold disabled:opacity-50 ${highlight ? 'bg-white text-brand' : 'bg-brand text-white'}`}
                >
                  {paddleLoadingPlan === plan.id ? 'Starting checkout…' : `Subscribe $${plan.amountUsd}/mo`}
                </button>
              </article>
            )
          })}
        </div>
      </section>
    )}

    {pending && <section className="rounded-3xl border border-amber-200 bg-amber-50 p-6"><div className="flex gap-3"><Clock className="shrink-0 text-amber-700" size={21} /><div className="w-full"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-amber-900">Pending invoice {pending.referenceId}</h2><span className="rounded-full bg-amber-100 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-900">{pendingMethod === 'raast' ? 'Raast' : 'Bank transfer'}</span></div><p className="mt-1 text-xs text-amber-800">Transfer exactly PKR {pending.amount.toLocaleString()}, using the invoice reference where possible.</p>{instructions ? <>{(instructions.demoMethods?.includes(pendingMethod) ?? instructions.isDemo) && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">Demo payment details only — do not transfer real money. Replace them before launch.</div>}{pendingMethod === 'raast' ? <dl className="mt-4 grid gap-3 rounded-2xl bg-white p-4 text-xs sm:grid-cols-2"><div><dt className="text-muted">Account title</dt><dd className="mt-1 font-semibold">{instructions.accountTitle}</dd></div><div><dt className="text-muted">Raast ID</dt><dd className="mt-1 font-mono font-semibold">{instructions.raastId}</dd></div></dl> : <dl className="mt-4 grid gap-3 rounded-2xl bg-white p-4 text-xs sm:grid-cols-2"><div><dt className="text-muted">Account title</dt><dd className="mt-1 font-semibold">{instructions.accountTitle}</dd></div><div><dt className="text-muted">Bank</dt><dd className="mt-1 font-semibold">{instructions.bank}</dd></div><div><dt className="text-muted">Account number</dt><dd className="mt-1 font-mono font-semibold">{instructions.accountNumber}</dd></div><div><dt className="text-muted">IBAN</dt><dd className="mt-1 break-all font-mono font-semibold">{instructions.iban}</dd></div></dl>}</> : <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">Payment details are temporarily unavailable. Please contact support before transferring money.</p>}{pending.transactionRef ? <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-green-800"><CheckCircle2 size={17} />Receipt and reference <code>{pending.transactionRef}</code> submitted. Waiting for funds verification.</p> : instructions && <button type="button" onClick={() => { setTransactionPayment(pending); setPaidAmount(String(pending.amount)); setError('') }} className="mt-4 rounded-full bg-amber-800 px-5 py-2.5 text-xs font-semibold text-white">Submit payment evidence</button>}</div></div></section>}

    <section className="rounded-3xl border border-line bg-white p-6"><div className="flex items-center gap-2"><Receipt size={18} className="text-brand" /><h2 className="font-bold">Payment history</h2></div>{payments.length === 0 ? <p className="py-8 text-center text-sm text-muted">No payment requests yet.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="border-b text-muted"><tr><th className="py-3">Invoice</th><th>Plan</th><th>Amount</th><th>Transaction</th><th>Status</th></tr></thead><tbody className="divide-y divide-line">{payments.map((payment) => <tr key={payment.id}><td className="py-3 font-mono font-bold">{payment.referenceId}</td><td className="capitalize">{payment.planId.replace('_', ' ')}</td><td>{payment.currency === 'USD' ? `$${payment.amount.toLocaleString()}` : `PKR ${payment.amount.toLocaleString()}`}</td><td className="font-mono">{payment.transactionRef || '—'}</td><td className="capitalize">{payment.status}{payment.rejectionReason ? <p className="text-[10px] text-red-700">{payment.rejectionReason}</p> : null}</td></tr>)}</tbody></table></div>}</section>

    {activationOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setActivationOpen(false) }}><form onSubmit={requestActivation} className="w-full max-w-lg rounded-3xl bg-white p-7"><CreditCard size={22} className="text-brand" /><h2 className="mt-3 text-2xl font-bold">Request {plans[selectedPlan].name}</h2><p className="mt-1 text-sm text-muted">PKR {plans[selectedPlan].amount.toLocaleString()} per month</p><fieldset className="mt-5"><legend className="text-xs font-semibold">Choose payment method</legend><div className="mt-2 grid grid-cols-2 gap-3"><label className={`cursor-pointer rounded-2xl border p-4 transition ${paymentMethod === 'raast' ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-line'}`}><input type="radio" name="paymentMethod" value="raast" checked={paymentMethod === 'raast'} onChange={() => setPaymentMethod('raast')} className="sr-only" /><span className="block text-sm font-bold">Raast</span><span className="mt-1 block text-[11px] text-muted">Pay using a Raast ID</span></label><label className={`cursor-pointer rounded-2xl border p-4 transition ${paymentMethod === 'bank_transfer' ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-line'}`}><input type="radio" name="paymentMethod" value="bank_transfer" checked={paymentMethod === 'bank_transfer'} onChange={() => setPaymentMethod('bank_transfer')} className="sr-only" /><span className="block text-sm font-bold">Bank transfer</span><span className="mt-1 block text-[11px] text-muted">Use account and IBAN</span></label></div></fieldset><label className="mt-4 block text-xs font-semibold">Optional note<textarea maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1.5 min-h-20 w-full rounded-xl border p-3 text-sm font-normal" placeholder="Contact details or setup note" /></label>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setActivationOpen(false)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button><button disabled={submitting} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Creating…' : 'Create payment request'}</button></div></form></div>}

    {transactionPayment && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setTransactionPayment(null) }}><form onSubmit={submitTransaction} className="my-auto w-full max-w-lg rounded-3xl bg-white p-7"><h2 className="text-xl font-bold">Submit payment evidence</h2><p className="mt-1 text-xs text-muted">Invoice {transactionPayment.referenceId} · Exact amount PKR {transactionPayment.amount.toLocaleString()}</p><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="block text-xs font-semibold">Sender account title<input required minLength={3} maxLength={120} value={payerName} onChange={(event) => setPayerName(event.target.value)} className="ui-field mt-1.5 text-sm font-normal" placeholder="Name shown on sender account" /></label><label className="block text-xs font-semibold">Paid amount (PKR)<input required type="number" min={transactionPayment.amount} max={transactionPayment.amount} value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} className="ui-field mt-1.5 text-sm font-normal" /></label><DateTimePicker required label="Payment date and time" max={new Date()} value={paidAt} onChange={setPaidAt} /><label className="block text-xs font-semibold">{transactionPayment.paymentMethod === 'bank_transfer' ? 'Bank transaction ID' : 'Raast transaction ID'}<input required minLength={4} maxLength={100} value={transactionRef} onChange={(event) => setTransactionRef(event.target.value)} className="ui-field mt-1.5 font-mono text-sm font-normal" placeholder={transactionPayment.paymentMethod === 'bank_transfer' ? 'e.g. BANK-123456' : 'e.g. RAAST-123456'} /></label></div><label className="mt-4 block cursor-pointer rounded-2xl border border-dashed border-line bg-surface-subtle p-5 text-center transition hover:border-brand"><input required={!receipt} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => chooseReceipt(event.target.files?.[0])} /><span className="flex items-center justify-center gap-2 text-sm font-semibold text-brand">{receipt ? <FileImage size={18} /> : <Upload size={18} />}{receipt ? receipt.name : 'Upload payment receipt screenshot'}</span><span className="mt-1 block text-[11px] text-muted">JPG, PNG or WebP · maximum 1.5 MB</span></label><p className="mt-3 text-[11px] leading-5 text-muted">The receipt is private evidence visible only to the website owner. Never upload a bank password, PIN, OTP, card number, or identity document.</p>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setTransactionPayment(null)} className="ui-button-secondary rounded-xl px-4 py-2 text-sm">Cancel</button><button disabled={submitting || !receipt || !paidAt} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit for verification'}</button></div></form></div>}
  </div>
}
