'use client'

import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Bot, Building2, Check, CheckCircle2, ClipboardList, Eye, EyeOff, KeyRound, MapPin, MessageSquareText, Pause, Play, Plus, Save, Sparkles, Trash2, Zap } from 'lucide-react'
import api from '@/lib/api'
import type { BusinessConfigurationInput, PublicBusiness } from '@shared/types'
import { resolveActiveBusiness } from '@/lib/activeBusiness'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import CustomSelect from '@/components/ui/Select'
import { peekQuery, queryOnce } from '@/lib/queryCache'

type FormState = BusinessConfigurationInput

const initial: FormState = {
  name: '', industry: 'aesthetic_clinic', description: '', address: '', openingHours: '',
  bookingInstructions: '', emergencyContact: '', knowledgeBase: '', systemPrompt: '',
  structuredKnowledge: { services: [], faqs: [] },
  assistantName: 'Business Assistant', welcomeMessage: 'Thank you for contacting us. How can we help you today?', language: 'english',
  workflowMode: 'appointments', timezone: 'Asia/Karachi',
  whatsappPhoneNumber: '', whatsappPhoneNumberId: '', whatsappBusinessId: '', whatsappAccessToken: '', isBotPaused: false,
}

const steps = [
  { title: 'Business', short: 'Business profile', icon: Building2 },
  { title: 'Offerings', short: 'Services & prices', icon: Sparkles },
  { title: 'Operations', short: 'Location & hours', icon: MapPin },
  { title: 'Leads', short: 'Enquiry capture', icon: ClipboardList },
  { title: 'Assistant', short: 'Tone & language', icon: Bot },
  { title: 'Review', short: 'Review & connect', icon: CheckCircle2 },
] as const

export default function BotConfigPage() {
  const { businessId: activeBusinessId } = useBusinessSelection()
  const router = useRouter()
  const [businessId, setBusinessId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(initial)
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      let id = new URLSearchParams(window.location.search).get('id') || activeBusinessId
      if (!id) {
        const list: any = await api.get('/businesses')
        id = resolveActiveBusiness(list.data || [])?.id || ''
      }
      if (!id) return
      setBusinessId(id)
      const key = `business-config:${id}`
      const cached = peekQuery<PublicBusiness>(key)
      if (cached) setLoading(false)
      const data = await queryOnce(key, async () => {
        const response: any = await api.get(`/businesses/${id}`)
        return response.data as PublicBusiness
      }, 30_000)
      setForm((current) => {
        const structuredKnowledge = data.structuredKnowledge && Array.isArray(data.structuredKnowledge.services) && Array.isArray(data.structuredKnowledge.faqs)
          ? data.structuredKnowledge
          : current.structuredKnowledge
        return {
          ...current,
          ...Object.fromEntries((Object.keys(current) as Array<keyof FormState>).map((key) => {
            if (key === 'whatsappAccessToken') return [key, '']
            if (key === 'structuredKnowledge') return [key, structuredKnowledge]
            return [key, data[key] ?? current[key]]
          })),
          whatsappAccessToken: '',
        }
      })
    }
    load().catch(() => setError('We could not load the business settings.')).finally(() => setLoading(false))
  }, [activeBusinessId])

  const readiness = useMemo(() => {
    const hasKnowledge = Boolean(form.knowledgeBase.trim() || form.structuredKnowledge.services.some((item) => item.name.trim()) || form.structuredKnowledge.faqs.some((item) => item.question.trim() && item.answer.trim()))
    const fields = [form.name, form.industry, form.description, form.address, form.openingHours, hasKnowledge, form.bookingInstructions, form.assistantName, form.welcomeMessage, form.language]
    return Math.round((fields.filter((value) => typeof value === 'boolean' ? value : value.trim()).length / fields.length) * 100)
  }, [form])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setSaved(false)
    setForm((current) => ({ ...current, [key]: value }))
  }

  const validateStep = () => {
    if (step === 0 && (!form.name.trim() || !form.description.trim())) return 'Add a business name and short description to continue.'
    if (step === 1 && !form.knowledgeBase.trim() && !form.structuredKnowledge.services.some((item) => item.name.trim()) && !form.structuredKnowledge.faqs.some((item) => item.question.trim() && item.answer.trim())) return 'Add at least one approved service, product, price, or FAQ.'
    if (step === 2 && (!form.address.trim() || !form.openingHours.trim())) return 'Add the business address and opening hours.'
    if (step === 3 && !form.bookingInstructions.trim()) return 'Explain which customer details staff need for follow-up.'
    if (step === 4 && (!form.assistantName.trim() || !form.welcomeMessage.trim())) return 'Add an assistant name and welcome message.'
    return ''
  }

  const save = async (moveNext = false) => {
    const validationError = validateStep()
    if (validationError) { setError(validationError); return false }
    setSaving(true); setError(''); setSaved(false)
    try {
      const payload: Record<string, unknown> = { ...form }
      if (!payload.whatsappAccessToken) delete payload.whatsappAccessToken
      const response: any = businessId
        ? await api.patch(`/businesses/${businessId}`, payload)
        : await api.post('/businesses', payload)
      const id = response.data.id
      if (!businessId) router.replace(`/dashboard/bot-config?id=${id}`)
      setBusinessId(id); setSaved(true)
      if (moveNext && step < steps.length - 1) setStep((current) => current + 1)
      return true
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'The business settings could not be saved.')
      return false
    } finally { setSaving(false) }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void save(step < steps.length - 1) }
  const finish = async () => {
    const savedSuccessfully = await save(false)
    if (savedSuccessfully) router.push('/dashboard/test-assistant')
  }

  if (loading) return <PageLoadingShell eyebrow="Guided business onboarding" title="Build an assistant customers can trust." />

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div><p className="page-eyebrow">Guided business onboarding</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Build an assistant customers can trust.</h1><p className="page-copy mt-3 max-w-2xl">Complete one focused step at a time. Your progress is saved as you continue.</p></div>
        <div className="min-w-48 rounded-2xl bg-white px-5 py-4 card-shadow"><div className="flex items-center justify-between text-sm"><span className="text-[#69756f]">Setup readiness</span><strong>{readiness}%</strong></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-subtle"><div className="h-full rounded-full bg-brand-mid transition-all" style={{ width: `${readiness}%` }} /></div></div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[250px_1fr]">
        <aside className="rounded-3xl bg-brand p-4 text-white lg:self-start">
          {steps.map(({ title, short, icon: Icon }, index) => {
            const complete = index < step
            const active = index === step
            return <button key={title} type="button" onClick={() => setStep(index)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${active ? 'bg-white text-brand' : 'text-brand-soft hover:bg-white/10 hover:text-white'}`}><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${active ? 'bg-brand-soft' : complete ? 'bg-brand-soft text-brand' : 'bg-white/10'}`}>{complete ? <Check size={15} /> : <Icon size={15} />}</span><span><span className="block text-xs opacity-70">Step {index + 1}</span><span className="block text-sm font-semibold">{short}</span></span></button>
          })}
        </aside>

        <form onSubmit={submit} className="overflow-hidden rounded-3xl bg-white card-shadow">
          <div className="border-b border-line px-6 py-6 sm:px-9"><p className="text-xs font-semibold uppercase tracking-[.17em] text-subtle">Step {step + 1} of {steps.length}</p><h2 className="mt-2 text-2xl font-semibold">{steps[step].title}</h2></div>
          <div className="min-h-[470px] p-6 sm:p-9">
            {error && <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">{error}</div>}
            {saved && <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#cde1d5] bg-brand-soft px-5 py-4 text-sm text-[#276046]"><CheckCircle2 size={17} />Progress saved.</div>}
            {step === 0 && <BusinessStep form={form} set={set} applyPreset={(preset) => { setSaved(false); setForm((current) => ({ ...current, ...preset })) }} />}
            {step === 1 && <OfferingsStep form={form} set={set} />}
            {step === 2 && <OperationsStep form={form} set={set} />}
            {step === 3 && <LeadsStep form={form} set={set} />}
            {step === 4 && <AssistantStep form={form} set={set} />}
            {step === 5 && <ReviewStep form={form} set={set} businessId={businessId} readiness={readiness} />}
          </div>
          <div className="flex flex-col-reverse justify-between gap-3 border-t border-line bg-surface-subtle px-6 py-4 sm:flex-row sm:px-9">
            <button type="button" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0} className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-[#56625d] disabled:invisible"><ArrowLeft size={16} />Back</button>
            <div className="flex flex-col gap-3 sm:flex-row"><button type="button" onClick={() => void save(false)} disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-5 py-3 text-sm font-semibold disabled:opacity-50"><Save size={16} />Save progress</button>{step < steps.length - 1 ? <button disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save & continue'}<ArrowRight size={16} /></button> : <button type="button" onClick={() => void finish()} disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save & test assistant'} <ArrowRight size={16} /></button>}</div>
          </div>
        </form>
      </div>
    </div>
  )
}

function PageLoadingShell({ eyebrow, title }: { eyebrow: string; title: string }) { return <div className="mx-auto max-w-6xl"><p className="page-eyebrow">{eyebrow}</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">{title}</h1><div className="mt-8 grid animate-pulse gap-6 lg:grid-cols-[250px_1fr]"><div className="h-[430px] rounded-3xl bg-brand/15" /><div className="h-[590px] rounded-3xl bg-white card-shadow" /></div></div> }

function BusinessStep({ form, set, applyPreset }: StepProps & { applyPreset: (preset: Partial<FormState>) => void }) {
  return (
    <StepIntro icon={<Building2 />} title="Tell us what the business does" text="This information gives the assistant context and helps choose the correct safety rules.">
      <div className="rounded-2xl border border-line bg-surface-subtle/70 p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">Quick-fill 60-second demo presets</p>
        <p className="mt-1 text-xs text-muted">Pre-load realistic services, PKR pricing, FAQs, and workflow mode for instant prospect demos.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {demoPresets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset.values)}
              className="rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Business name" required value={form.name} onChange={(value) => set('name', value)} placeholder="Example Aesthetics" />
        <Select label="Business type" value={form.industry} onChange={(value) => set('industry', value)} options={industries} />
      </div>
      <Area rows={5} label="Short business description" value={form.description} onChange={(value) => set('description', value)} placeholder="Describe the customers you serve and the products or services you provide." />
    </StepIntro>
  )
}
function OfferingsStep({ form, set }: StepProps) {
  const updateStructured = (value: FormState['structuredKnowledge']) => set('structuredKnowledge', value)
  const services = form.structuredKnowledge.services
  const faqs = form.structuredKnowledge.faqs
  return <StepIntro icon={<Sparkles />} title="Add approved services, prices and FAQs" text="Structured facts improve matching and keep staff information consistent.">
    <section><div className="flex items-center justify-between"><div><h4 className="font-semibold">Services and prices</h4><p className="mt-1 text-xs text-muted">Add only prices and descriptions staff can confirm.</p></div><button type="button" onClick={() => updateStructured({ ...form.structuredKnowledge, services: [...services, { name: '', price: '', description: '' }] })} className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-mid"><Plus size={14} />Add service</button></div>
      <div className="mt-4 space-y-3">{services.length === 0 ? <EmptyBuilder text="No structured services yet." /> : services.map((service, index) => <div key={index} className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[1fr_.6fr_1.2fr_auto]"><SmallField label="Service" value={service.name} set={(value) => updateStructured({ ...form.structuredKnowledge, services: services.map((item, itemIndex) => itemIndex === index ? { ...item, name: value } : item) })} /><SmallField label="Price" value={service.price} set={(value) => updateStructured({ ...form.structuredKnowledge, services: services.map((item, itemIndex) => itemIndex === index ? { ...item, price: value } : item) })} /><SmallField label="Description" value={service.description} set={(value) => updateStructured({ ...form.structuredKnowledge, services: services.map((item, itemIndex) => itemIndex === index ? { ...item, description: value } : item) })} /><button type="button" aria-label="Remove service" onClick={() => updateStructured({ ...form.structuredKnowledge, services: services.filter((_, itemIndex) => itemIndex !== index) })} className="self-end rounded-xl p-3 text-[#a25242] hover:bg-[#faece8]"><Trash2 size={17} /></button></div>)}</div>
    </section>
    <section><div className="flex items-center justify-between"><div><h4 className="font-semibold">Frequently asked questions</h4><p className="mt-1 text-xs text-muted">Give one approved answer for each common question.</p></div><button type="button" onClick={() => updateStructured({ ...form.structuredKnowledge, faqs: [...faqs, { question: '', answer: '' }] })} className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-mid"><Plus size={14} />Add FAQ</button></div>
      <div className="mt-4 space-y-3">{faqs.length === 0 ? <EmptyBuilder text="No structured FAQs yet." /> : faqs.map((faq, index) => <div key={index} className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[1fr_1.4fr_auto]"><SmallField label="Question" value={faq.question} set={(value) => updateStructured({ ...form.structuredKnowledge, faqs: faqs.map((item, itemIndex) => itemIndex === index ? { ...item, question: value } : item) })} /><SmallField label="Approved answer" value={faq.answer} set={(value) => updateStructured({ ...form.structuredKnowledge, faqs: faqs.map((item, itemIndex) => itemIndex === index ? { ...item, answer: value } : item) })} /><button type="button" aria-label="Remove FAQ" onClick={() => updateStructured({ ...form.structuredKnowledge, faqs: faqs.filter((_, itemIndex) => itemIndex !== index) })} className="self-end rounded-xl p-3 text-[#a25242] hover:bg-[#faece8]"><Trash2 size={17} /></button></div>)}</div>
    </section>
    <Area rows={8} label="Additional approved facts and policies" value={form.knowledgeBase} onChange={(value) => set('knowledgeBase', value)} placeholder={'We accept cash and bank transfer.\nAppointments can be rescheduled with 24 hours notice.'} />
    <Tip>Never add promises, unapproved prices, or information staff cannot confirm.</Tip>
  </StepIntro>
}
function OperationsStep({ form, set }: StepProps) { return <StepIntro icon={<MapPin />} title="Help customers find and contact you" text="Add the exact location and schedule staff can reliably honour."><Field label="Business address" required value={form.address} onChange={(value) => set('address', value)} placeholder="Building, street, area, city" /><Area label="Opening hours" value={form.openingHours} onChange={(value) => set('openingHours', value)} placeholder={'Monday–Saturday: 10am–7pm\nSunday: Closed'} /><Field label="Escalation contact (optional)" value={form.emergencyContact} onChange={(value) => set('emergencyContact', value)} placeholder="+92 300 0000000" /></StepIntro> }
function LeadsStep({ form, set }: StepProps) {
  return (
    <StepIntro icon={<ClipboardList />} title="Define what to collect from interested customers" text="These instructions guide the assistant when someone wants to book, order, request a quote, or speak to staff.">
      <div className="grid gap-5 sm:grid-cols-2">
        <Select
          label="Automation workflow mode"
          value={form.workflowMode || 'appointments'}
          onChange={(value) => set('workflowMode', value)}
          options={[
            ['appointments', 'Appointments & WhatsApp reminders (Phase 1)'],
            ['cod_confirmation', 'COD order confirmation — Shopify/WooCommerce (Phase 2)'],
            ['general', 'General Q&A & lead capture'],
          ]}
        />
        <Select
          label="Business timezone"
          value={form.timezone || 'Asia/Karachi'}
          onChange={(value) => set('timezone', value)}
          options={[
            ['Asia/Karachi', 'Pakistan (Asia/Karachi, PKT)'],
            ['Asia/Dubai', 'UAE (Asia/Dubai, GST)'],
            ['Europe/London', 'UK (Europe/London)'],
            ['America/New_York', 'US Eastern (America/New_York)'],
            ['UTC', 'UTC'],
          ]}
        />
      </div>
      <Area rows={7} label="Lead or booking instructions" value={form.bookingInstructions} onChange={(value) => set('bookingInstructions', value)} placeholder="Ask for the customer's name, interested service, preferred date and time, and phone number. Tell them staff will confirm availability." />
      <Tip>Avoid asking for sensitive medical or payment information in the first WhatsApp conversation.</Tip>
    </StepIntro>
  )
}
function AssistantStep({ form, set }: StepProps) { return <StepIntro icon={<Bot />} title="Choose how the assistant communicates" text="Keep the name friendly, the welcome message short, and custom rules specific."><div className="grid gap-5 sm:grid-cols-2"><Field label="Assistant name" required value={form.assistantName} onChange={(value) => set('assistantName', value)} placeholder="Business Assistant" /><Select label="Conversation language" value={form.language} onChange={(value) => set('language', value)} options={[['english', 'English'], ['urdu', 'Urdu'], ['roman_urdu', 'Roman Urdu']]} /></div><Area label="Welcome message" value={form.welcomeMessage} onChange={(value) => set('welcomeMessage', value)} placeholder="Thank you for contacting us. How can we help you today?" /><Area rows={5} label="Additional assistant rules (optional)" value={form.systemPrompt} onChange={(value) => set('systemPrompt', value)} placeholder="For example: Keep replies warm and concise. Always offer a staff follow-up for treatment questions." /></StepIntro> }
function ReviewStep({ form, set, businessId, readiness }: StepProps & { businessId: string | null; readiness: number }) {
  const [showAdvanced, setShowAdvanced] = useState(Boolean(form.whatsappPhoneNumber || form.whatsappPhoneNumberId))
  const [embeddedStatus, setEmbeddedStatus] = useState('')
  const [connectingMeta, setConnectingMeta] = useState(false)
  const isConnected = Boolean(form.whatsappPhoneNumber && form.whatsappPhoneNumberId)

  const launchEmbeddedSignup = async () => {
    if (!businessId) {
      setEmbeddedStatus('Save your business profile first before launching Meta Embedded Signup.')
      return
    }
    setConnectingMeta(true)
    setEmbeddedStatus('')
    try {
      const cfgRes: any = await api.get('/whatsapp/embedded-signup/config')
      const cfg = cfgRes.data
      if (!cfg?.enabled || !cfg.appId || !cfg.configId) {
        setEmbeddedStatus('Meta Embedded Signup requires META_APP_ID, META_APP_SECRET, and META_EMBEDDED_SIGNUP_CONFIG_ID on the server. Use Advanced credentials below for manual setup.')
        return
      }

      const w = window as any
      if (!w.FB) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = 'https://connect.facebook.net/en_US/sdk.js'
          script.async = true
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('Could not load Meta SDK'))
          document.body.appendChild(script)
        })
      }

      w.FB.init({ appId: cfg.appId, autoLogAppEvents: true, xfbml: false, version: cfg.graphVersion || 'v23.0' })

      let sessionWabaId = ''
      let sessionPhoneId = ''
      const onMetaMessage = (event: MessageEvent) => {
        if (!event.origin.endsWith('facebook.com')) return
        try {
          const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
          if (parsed?.type === 'WA_EMBEDDED_SIGNUP' && parsed.event === 'FINISH') {
            sessionWabaId = parsed.data?.waba_id || ''
            sessionPhoneId = parsed.data?.phone_number_id || ''
          }
        } catch {
          // Ignore non-JSON frames
        }
      }
      window.addEventListener('message', onMetaMessage)

      w.FB.login(
        async (response: any) => {
          window.removeEventListener('message', onMetaMessage)
          const code = response?.authResponse?.code
          if (!code) {
            setEmbeddedStatus('Meta signup popup was closed before completing authorization.')
            setConnectingMeta(false)
            return
          }
          try {
            const done: any = await api.post('/whatsapp/embedded-signup/complete', {
              businessId,
              code,
              wabaId: sessionWabaId || undefined,
              phoneNumberId: sessionPhoneId || undefined,
            })
            const updated = done.data?.business
            if (updated?.whatsappPhoneNumber) set('whatsappPhoneNumber', updated.whatsappPhoneNumber)
            if (updated?.whatsappPhoneNumberId) set('whatsappPhoneNumberId', updated.whatsappPhoneNumberId)
            if (updated?.whatsappBusinessId) set('whatsappBusinessId', updated.whatsappBusinessId)
            setEmbeddedStatus('WhatsApp Business connected and webhooks subscribed automatically!')
          } catch (err: any) {
            setEmbeddedStatus(err?.error?.message || err?.message || 'Failed to finish Meta Embedded Signup.')
          } finally {
            setConnectingMeta(false)
          }
        },
        {
          config_id: cfg.configId,
          response_type: 'code',
          override_default_response_type: true,
          extras: { setup: {}, featureType: '', sessionInfoVersion: '3' },
        }
      )
    } catch (err: any) {
      setEmbeddedStatus(err?.error?.message || err?.message || 'Could not launch Meta Embedded Signup.')
      setConnectingMeta(false)
    }
  }

  return (
    <div className="space-y-7">
      <div className="rounded-2xl bg-brand p-6 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-[#b9d0c6]">Profile readiness</p>
            <p className="mt-1 text-4xl font-semibold">{readiness}%</p>
          </div>
          <CheckCircle2 size={36} className="text-brand-soft" />
        </div>
        <p className="mt-4 text-sm leading-6 text-[#c7ddd3]">
          {readiness === 100
            ? 'Your business profile is fully configured and ready for free simulator testing.'
            : 'Complete the missing information to ensure high-accuracy responses.'}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Summary label="Business" value={form.name} />
        <Summary label="Business type" value={industries.find(([value]) => value === form.industry)?.[1] || form.industry} />
        <Summary label="Assistant" value={form.assistantName} />
        <Summary label="Language" value={form.language.replace('_', ' ')} />
      </div>

      {/* Option B: Free Sandbox vs Live WhatsApp Integration */}
      <section className="rounded-2xl border border-line bg-surface-subtle p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${isConnected ? 'bg-[#e2f2e8] text-[#1c6346]' : 'bg-[#eef5f1] text-brand'}`}>
              {isConnected ? <CheckCircle2 size={20} /> : <Sparkles size={20} />}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-ink">
                  {isConnected ? 'WhatsApp Cloud API Connected' : 'Free Simulator Sandbox Active'}
                </h3>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${isConnected ? 'bg-[#e2f2e8] text-[#1c6346]' : 'bg-brand-soft text-[#2b5d49]'}`}>
                  {isConnected ? `+${form.whatsappPhoneNumber}` : 'Free Tier'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-5 text-[#6c7873]">
                {isConnected
                  ? 'Your live WhatsApp business number is active and answering incoming customer queries.'
                  : 'Connect your WhatsApp Business number in 60 seconds with Meta Embedded Signup, or test in the free simulator first.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {!isConnected && (
              <button
                type="button"
                disabled={connectingMeta}
                onClick={() => void launchEmbeddedSignup()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#10372b] disabled:opacity-50"
              >
                <Zap size={14} /> {connectingMeta ? 'Connecting Meta…' : 'Connect WhatsApp with Meta'}
              </button>
            )}
            {!isConnected && (
              <Link
                href="/dashboard/billing"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 py-2.5 text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                Activate Pilot Plan
              </Link>
            )}
          </div>
        </div>

        {embeddedStatus && (
          <p className="mt-4 rounded-xl border border-line bg-white px-4 py-3 text-xs text-ink">
            {embeddedStatus}
          </p>
        )}

        {/* Developer / Custom Meta Credentials Toggle */}
        <div className="mt-6 border-t border-line pt-4">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex items-center gap-2 text-xs font-semibold text-[#506059] hover:text-brand"
          >
            <KeyRound size={14} />
            <span>{showAdvanced ? 'Hide Meta Cloud API credentials' : 'Advanced: Configure custom Meta Cloud API credentials'}</span>
          </button>

          {showAdvanced && (
            <div className="mt-4 grid gap-5 sm:grid-cols-2 rounded-2xl bg-white p-5 border border-line">
              <Field label="Business WhatsApp number" value={form.whatsappPhoneNumber} onChange={(value) => set('whatsappPhoneNumber', value.replace(/\D/g, ''))} placeholder="923001234567" />
              <Field label="Phone number ID" value={form.whatsappPhoneNumberId} onChange={(value) => set('whatsappPhoneNumberId', value)} placeholder="From Meta WhatsApp setup" />
              <Field label="Business account ID" value={form.whatsappBusinessId} onChange={(value) => set('whatsappBusinessId', value)} placeholder="WhatsApp Business Account ID" />
              <Field type="password" label="Permanent access token" value={form.whatsappAccessToken} onChange={(value) => set('whatsappAccessToken', value)} placeholder={businessId ? 'Leave blank to keep existing token' : 'Meta access token'} />
            </div>
          )}
        </div>
      </section>

      {businessId && (
        <button
          type="button"
          onClick={() => set('isBotPaused', !form.isBotPaused)}
          className={`inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold ${
            form.isBotPaused ? 'bg-[#e7eee9] text-brand' : 'bg-[#f8e7e1] text-[#9b4b38]'
          }`}
        >
          {form.isBotPaused ? <Play size={16} /> : <Pause size={16} />}
          {form.isBotPaused ? 'Resume assistant after save' : 'Pause assistant after save'}
        </button>
      )}
    </div>
  )
}

type StepProps = { form: FormState; set: <K extends keyof FormState>(key: K, value: FormState[K]) => void }
function StepIntro({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children: ReactNode }) { return <div><div className="flex items-start gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">{icon}</span><div><h3 className="text-xl font-semibold">{title}</h3><p className="mt-1 max-w-2xl text-sm leading-6 text-[#74807b]">{text}</p></div></div><div className="mt-8 space-y-6">{children}</div></div> }
function Field({ label, value, onChange, placeholder, required, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; required?: boolean; type?: string }) {
  const [revealed, setRevealed] = useState(false)
  const isSecret = type === 'password'
  return <label className="block text-sm font-medium text-ink">{label}<span className="relative mt-2 block"><input type={isSecret && revealed ? 'text' : type} required={required} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={`ui-field ${isSecret ? 'pr-12' : ''}`} />{isSecret && <button type="button" aria-label={revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={revealed} onClick={() => setRevealed((current) => !current)} className="ui-icon-button absolute right-1.5 top-1/2 -translate-y-1/2">{revealed ? <EyeOff size={18} /> : <Eye size={18} />}</button>}</span></label>
}
function Area({ label, value, onChange, placeholder, rows = 4 }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; rows?: number }) { return <label className="block text-sm font-medium text-ink">{label}<textarea rows={rows} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-2 w-full resize-y rounded-xl border border-line px-4 py-3 leading-6 outline-none transition focus:border-brand-mid focus:ring-2 focus:ring-brand-soft" /></label> }
function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: readonly (readonly [string, string])[] }) { return <CustomSelect label={label} value={value} onChange={onChange} options={options.map(([optionValue, optionLabel]) => ({ value: optionValue, label: optionLabel }))} /> }
function Tip({ children }: { children: ReactNode }) { return <div className="flex gap-3 rounded-2xl bg-[#f0f5f1] px-5 py-4 text-sm leading-6 text-[#50625a]"><MessageSquareText className="mt-0.5 shrink-0 text-brand-mid" size={18} />{children}</div> }
function Summary({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl bg-surface-subtle p-5"><p className="text-xs font-semibold uppercase tracking-[.13em] text-[#8b9590]">{label}</p><p className="mt-2 font-semibold capitalize">{value || 'Not added'}</p></div> }
function SmallField({ label, value, set }: { label: string; value: string; set: (value: string) => void }) { return <label className="text-xs font-medium text-[#65716c]">{label}<input value={value} onChange={(event) => set(event.target.value)} className="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-[#18201d] outline-none" /></label> }
function EmptyBuilder({ text }: { text: string }) { return <p className="rounded-2xl bg-surface-subtle px-4 py-5 text-center text-sm text-subtle">{text}</p> }

const industries = [
  ['aesthetic_clinic', 'Aesthetic clinic'], ['medical_clinic', 'Medical clinic'], ['restaurant', 'Restaurant or cafe'],
  ['ecommerce', 'Ecommerce store'], ['shop', 'Retail shop'], ['salon', 'Salon or spa'], ['real_estate', 'Real estate'],
  ['automotive', 'Automotive'], ['tutor', 'Education or tutor'], ['professional_services', 'Professional services'], ['other', 'Other / custom'],
] as const

const demoPresets: Array<{ label: string; values: Partial<FormState> }> = [
  {
    label: 'Aesthetic Clinic (PK)',
    values: {
      name: 'Glow Aesthetics DHA',
      industry: 'aesthetic_clinic',
      description: 'Dermatologist-led skin, laser hair removal, and HydraFacial clinic in DHA Lahore.',
      address: '2nd Floor, Plaza 45, Sector Y, DHA Phase 3, Lahore',
      openingHours: 'Monday–Saturday: 11:00 AM – 8:00 PM\nSunday: Closed',
      bookingInstructions: 'Ask for the patient name, preferred treatment, and preferred slot from available times. Confirm that our receptionist will send an automated reminder.',
      assistantName: 'Aisha (Clinic Concierge)',
      welcomeMessage: 'Assalam-o-Alaikum! Welcome to Glow Aesthetics DHA. How can I help you with treatments, prices, or booking an appointment?',
      language: 'roman_urdu',
      workflowMode: 'appointments',
      timezone: 'Asia/Karachi',
      structuredKnowledge: {
        services: [
          { name: 'HydraFacial MD', price: 'PKR 12,000', description: '45-min deep pore cleanse & glow' },
          { name: 'Laser Hair Removal (Full Face)', price: 'PKR 6,500', description: 'FDA-approved diode laser per session' },
          { name: 'Dermatologist Consultation', price: 'PKR 3,000', description: 'Skin analysis & treatment plan' },
        ],
        faqs: [
          { question: 'Is female staff available?', answer: 'Yes, all laser and facial procedures are performed by trained female therapists.' },
          { question: 'Do you accept cards or Raast?', answer: 'Yes, we accept Cash, Visa/Mastercard, and Raast transfer at reception.' },
        ],
      },
      knowledgeBase: 'Free parking is available outside Sector Y Commercial. Please arrive 10 minutes before your slot.',
    },
  },
  {
    label: 'Dental Clinic (PK)',
    values: {
      name: 'Pearl Dental Studio',
      industry: 'medical_clinic',
      description: 'Family and cosmetic dentistry clinic specializing in scaling, whitening, braces, and implants.',
      address: 'Suite 12, F-7 Markaz, Islamabad',
      openingHours: 'Monday–Saturday: 10:00 AM – 7:00 PM\nSunday: Closed',
      bookingInstructions: 'Ask for the patient name, dental concern, and preferred appointment slot.',
      assistantName: 'Hina (Reception)',
      welcomeMessage: 'Assalam-o-Alaikum! Welcome to Pearl Dental Studio. Ask about scaling, whitening, or book an appointment slot.',
      language: 'english',
      workflowMode: 'appointments',
      timezone: 'Asia/Karachi',
      structuredKnowledge: {
        services: [
          { name: 'Scaling & Polishing', price: 'PKR 8,000', description: 'Ultrasonic tartar removal & polish' },
          { name: 'Teeth Whitening', price: 'PKR 25,000', description: 'Single-visit in-clinic LED whitening' },
          { name: 'Dental Checkup', price: 'PKR 2,500', description: 'Consultation and X-ray assessment' },
        ],
        faqs: [
          { question: 'Do you see walk-in patients?', answer: 'We recommend booking a slot so you have zero wait time, though urgent pain cases are prioritized.' },
        ],
      },
      knowledgeBase: 'Appointments can be rescheduled free of charge with 4 hours notice.',
    },
  },
  {
    label: 'Salon & Spa (PK)',
    values: {
      name: 'Noir Beauty Lounge',
      industry: 'salon',
      description: 'Luxury ladies hair, party makeup, bridal studio, and manicure/pedicure lounge.',
      address: 'Main Clifton Block 4, Karachi',
      openingHours: 'Tuesday–Sunday: 11:00 AM – 9:00 PM\nMonday: Closed',
      bookingInstructions: 'Ask for the client name, service needed, and preferred slot.',
      assistantName: 'Zara',
      welcomeMessage: 'Hello! Welcome to Noir Beauty Lounge. Ask about our hair, makeup packages, or open booking slots.',
      language: 'roman_urdu',
      workflowMode: 'appointments',
      timezone: 'Asia/Karachi',
      structuredKnowledge: {
        services: [
          { name: 'Signature Party Makeup', price: 'PKR 15,000', description: 'Includes lashes and hairstyling' },
          { name: 'Keratin Protein Treatment', price: 'PKR 18,000', description: 'Starts from PKR 18,000 depending on length' },
          { name: 'Spa Mani-Pedi', price: 'PKR 5,500', description: 'Relaxing exfoliation and polish' },
        ],
        faqs: [
          { question: 'Is advance required for bridal booking?', answer: 'Yes, 30% advance via Raast/bank confirms bridal dates.' },
        ],
      },
      knowledgeBase: 'Ladies-only studio with private bridal room.',
    },
  },
  {
    label: 'D2C COD Store (Shopify/Woo)',
    values: {
      name: 'Khaas Loom Studio',
      industry: 'ecommerce',
      description: 'Pakistani unstitched & pret clothing brand shipping nationwide via Cash on Delivery.',
      address: 'Gulberg III, Lahore (Online Store — Nationwide Delivery)',
      openingHours: 'Customer Support: Mon–Sat 10:00 AM – 8:00 PM',
      bookingInstructions: 'Help with size guide, delivery timelines, and COD order confirmations. For new orders ask for product name, size, and city.',
      assistantName: 'Khaas Support',
      welcomeMessage: 'Assalam-o-Alaikum! Welcome to Khaas Loom Studio. Ask about sizes, delivery charges, or confirm your COD order here.',
      language: 'roman_urdu',
      workflowMode: 'cod_confirmation',
      timezone: 'Asia/Karachi',
      structuredKnowledge: {
        services: [
          { name: '3-Piece Embroidered Linen Suit', price: 'PKR 6,950', description: 'Available in XS, S, M, L' },
          { name: '2-Piece Festive Pret', price: 'PKR 5,450', description: 'Ready to wear, nationwide COD' },
        ],
        faqs: [
          { question: 'What are delivery charges?', answer: 'Flat PKR 250 nationwide. Free delivery on orders above PKR 5,000.' },
          { question: 'What is the exchange policy?', answer: '7-day easy exchange for unused items with tags attached.' },
        ],
      },
      knowledgeBase: 'Standard delivery takes 2–4 working days across Pakistan via TCS / PostEx. All COD orders are confirmed on WhatsApp before dispatch.',
    },
  },
]

