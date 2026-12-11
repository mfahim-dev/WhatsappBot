'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Bot,
  CalendarClock,
  Check,
  CircleDollarSign,
  Copy,
  ExternalLink,
  FlaskConical,
  MessageCircle,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import api from '@/lib/api'
import type { AiProviderStatus, AppointmentSlot, DemoLink, Message, PublicBusiness } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { invalidateQueries, peekQuery, queryOnce, setQueryData } from '@/lib/queryCache'
import Select from '@/components/ui/Select'

type SimulatorBusiness = Pick<PublicBusiness, 'id' | 'name' | 'assistantName' | 'language' | 'workflowMode'>
type SimulatorMessage = Pick<Message, 'id' | 'role' | 'content'>

export default function TestAssistantPage() {
  const { business: selectedBusiness, businessId } = useBusinessSelection()
  const [business, setBusiness] = useState<SimulatorBusiness | null>(null)
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState<SimulatorMessage[]>([])
  const [upcomingSlots, setUpcomingSlots] = useState<AppointmentSlot[]>([])
  const [demoLinks, setDemoLinks] = useState<DemoLink[]>([])
  const [message, setMessage] = useState('')
  const [aiStatus, setAiStatus] = useState<AiProviderStatus | null>(null)
  const [mode, setMode] = useState<'ai' | 'preview' | 'handoff' | ''>('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  // Personalized demo link composer state
  const [prospectName, setProspectName] = useState('')
  const [prospectBusinessName, setProspectBusinessName] = useState('')
  const [prospectPhone, setProspectPhone] = useState('')
  const [demoLanguage, setDemoLanguage] = useState('roman_urdu')
  const [creatingDemo, setCreatingDemo] = useState(false)
  const [copiedToken, setCopiedToken] = useState('')
  const [demoError, setDemoError] = useState('')

  useEffect(() => {
    const load = async () => {
      if (!businessId || !selectedBusiness) { setLoading(false); return }
      const key = `simulator:${businessId}`
      const cached: any = peekQuery(key)
      if (!cached) setLoading(true)
      const payload: any = await queryOnce(key, async () => {
        const response: any = await api.get(`/simulator/bootstrap/${businessId}`)
        return response.data
      }, 30_000)
      setAiStatus(payload.status)
      setBusiness(payload.business)
      setConversationId(payload.conversation?.id || '')
      setMessages(payload.conversation?.messageHistory || [])
      setUpcomingSlots(payload.upcomingSlots || [])
      setDemoLinks(payload.demoLinks || [])
      if (payload.business?.language) setDemoLanguage(payload.business.language)
    }
    load().catch(() => setError('The test assistant could not be loaded.')).finally(() => setLoading(false))
  }, [businessId, selectedBusiness])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const send = async (event: FormEvent) => {
    event.preventDefault()
    const text = message.trim()
    if (!business || !text || sending) return
    setSending(true); setError(''); setMessage('')
    const temporary: SimulatorMessage = { id: `temp-${Date.now()}`, role: 'user', content: text }
    setMessages((current) => [...current, temporary])
    try {
      const response: any = await api.post('/simulator/message', { businessId: business.id, message: text })
      setConversationId(response.data.conversationId)
      setMode(response.data.mode)
      const detail: any = await api.get(`/conversations/${response.data.conversationId}`)
      setMessages(detail.data.messageHistory)
      setQueryData(`simulator:${business.id}`, {
        status: aiStatus,
        business,
        conversation: detail.data,
        upcomingSlots,
        demoLinks,
      })
    } catch (err: any) {
      setMessages((current) => current.filter((item) => item.id !== temporary.id))
      setMessage(text)
      setError(err?.error?.message || err?.message || 'The message could not be processed.')
    } finally { setSending(false) }
  }

  const reset = async () => {
    if (!business || !conversationId) return
    await api.delete(`/simulator/conversation/${business.id}`)
    invalidateQueries(`simulator:${business.id}`)
    setConversationId(''); setMessages([]); setMode(''); setError('')
  }

  const createDemoLink = async (event: FormEvent) => {
    event.preventDefault()
    if (!business || creatingDemo) return
    setCreatingDemo(true)
    setDemoError('')
    try {
      const response: any = await api.post(`/simulator/demos/${business.id}`, {
        prospectName,
        prospectBusinessName,
        prospectPhone,
        language: demoLanguage,
        expiresInDays: 7,
      })
      const created = response.data as DemoLink
      setDemoLinks((current) => [created, ...current])
      setProspectName('')
      setProspectBusinessName('')
      setProspectPhone('')
      invalidateQueries(`simulator:${business.id}`)
    } catch (err: any) {
      setDemoError(err?.error?.message || err?.message || 'Could not create demo link.')
    } finally {
      setCreatingDemo(false)
    }
  }

  const revokeDemoLink = async (demoId: string) => {
    if (!business) return
    await api.delete(`/simulator/demos/${business.id}/${demoId}`)
    setDemoLinks((current) => current.filter((item) => item.id !== demoId))
    invalidateQueries(`simulator:${business.id}`)
  }

  const buildDemoUrl = (token: string) => {
    if (typeof window === 'undefined') return `/demo/${token}`
    return `${window.location.origin}/demo/${token}`
  }

  const copyDemoLink = async (token: string) => {
    const url = buildDemoUrl(token)
    try {
      await navigator.clipboard.writeText(url)
      setCopiedToken(token)
      setTimeout(() => setCopiedToken(''), 2000)
    } catch {
      // Clipboard API unavailable
    }
  }

  const buildWhatsAppShareUrl = (demo: DemoLink) => {
    const url = buildDemoUrl(demo.token)
    const clinicName = demo.prospectBusinessName || business?.name || 'your business'
    const greeting = demo.prospectName ? `Assalam-o-Alaikum ${demo.prospectName}` : 'Assalam-o-Alaikum'
    const pitch =
      demo.language === 'english'
        ? `Hi${demo.prospectName ? ` ${demo.prospectName}` : ''}, I put together a quick interactive WhatsApp assistant demo customized for ${clinicName} (with 24/7 FAQs + appointment slots & reminders). Try it live here: ${url}`
        : `${greeting}, main ne ${clinicName} ke liye ek quick interactive WhatsApp AI assistant demo tayar kiya hai (24/7 replies + appointment slots aur automated reminders ke saath). Yahan live test karein: ${url}`
    const phone = demo.prospectPhone ? demo.prospectPhone.replace(/[^\d]/g, '') : ''
    return `https://wa.me/${phone}?text=${encodeURIComponent(pitch)}`
  }

  if (loading) return <TestAssistantSkeleton />
  if (!business) return <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 text-center card-shadow"><FlaskConical className="mx-auto text-brand" /><h1 className="page-title mt-5 text-4xl">Create your business first</h1><p className="mt-3 text-muted">The simulator uses your saved business information to answer test questions.</p><Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-white">Open Business Setup</Link></div>

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><p className="page-eyebrow">Private testing workspace</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Test your assistant</h1><p className="page-copy mt-3 max-w-2xl">Ask questions as a customer. Messages are saved to Conversations, and booking intent creates a test lead.</p></div>
          {conversationId && <button onClick={reset} className="ui-button-secondary"><RotateCcw size={16} />Reset test</button>}
        </div>

        {aiStatus && <div className="mt-6 grid gap-3 sm:grid-cols-2"><div className="flex items-start gap-3 rounded-2xl border border-[#d9e5dd] bg-brand-soft px-5 py-4"><ShieldCheck className="mt-0.5 shrink-0 text-brand-mid" size={19} /><div><p className="text-sm font-semibold">{aiStatus.provider}</p><p className="mt-1 text-xs leading-5 text-[#617069]">{aiStatus.mode === 'preview' ? 'Uses saved business facts with multilingual safety rules. No paid AI calls.' : `Live model: ${aiStatus.model}`}</p></div></div><div className="flex items-start gap-3 rounded-2xl border border-[#e5e0d6] bg-[#faf6ed] px-5 py-4"><CircleDollarSign className="mt-0.5 shrink-0 text-[#9a6b30]" size={19} /><div><p className="text-sm font-semibold">{aiStatus.mode === 'preview' ? '$0 API cost' : 'Usage-based API cost'}</p><p className="mt-1 text-xs leading-5 text-[#746a5d]">{aiStatus.mode === 'preview' ? 'You can complete Phase 4 testing for free.' : `$${aiStatus.inputUsdPerMillionTokens}/M input · $${aiStatus.outputUsdPerMillionTokens}/M output tokens`}</p></div></div></div>}

        {upcomingSlots.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white px-5 py-3.5 card-shadow">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
              <CalendarClock size={14} /> Live appointment slots:
            </span>
            {upcomingSlots.slice(0, 4).map((slot) => (
              <button
                key={slot.start}
                type="button"
                onClick={() => setMessage(`I want to book the ${slot.label} slot`)}
                className="rounded-full border border-[#d6e4dc] bg-brand-soft px-3 py-1 text-xs font-medium text-brand hover:bg-[#d8eadf]"
              >
                {slot.label}
              </button>
            ))}
            <Link href="/dashboard/appointments" className="ml-auto text-xs font-semibold text-brand-mid hover:underline">
              Manage slots →
            </Link>
          </div>
        )}

        <section className="mt-6 overflow-hidden rounded-3xl bg-white card-shadow">
          <header className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-7"><span className="grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand"><Bot size={19} /></span><div><p className="font-semibold">{business.assistantName || 'Business Assistant'}</p><p className="text-xs text-muted">Testing {business.name}</p></div>{mode && <span className="ml-auto rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold capitalize text-[#35624f]">{mode === 'preview' ? 'Preview mode' : `${mode} mode`}</span>}</header>
          <div className="h-[480px] overflow-y-auto bg-[#f7f7f3] px-4 py-6 sm:px-7">
            {messages.length === 0 ? <EmptyState onTry={setMessage} /> : <div className="space-y-4">{messages.map((item) => <div key={item.id} className={`flex gap-3 ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}>{item.role === 'assistant' && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-white"><Sparkles size={14} /></span>}<div className={`max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-6 ${item.role === 'user' ? 'rounded-br-md bg-[#d9eee2] text-[#19382d]' : 'rounded-bl-md bg-white text-[#38443f] card-shadow'}`}>{item.content}</div>{item.role === 'user' && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-line text-[#5c6963]"><UserRound size={14} /></span>}</div>)}</div>}
            {sending && <p className="mt-4 text-sm text-muted">Assistant is thinking…</p>}
            <div ref={bottomRef} />
          </div>
          {error && <div className="border-t border-red-100 bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
          <form onSubmit={send} className="border-t border-line p-4 sm:p-5"><div className="flex items-center gap-3 rounded-2xl border border-line px-4 py-2"><input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ask about services, prices, hours, location or booking…" maxLength={1000} className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" /><button disabled={sending || !message.trim()} className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-white disabled:opacity-40" aria-label="Send test message"><Send size={16} /></button></div></form>
        </section>
      </div>

      {/* Personalized Prospect Demo Generator (Close First Paying Clients) */}
      <section className="rounded-3xl border border-line bg-white p-6 card-shadow sm:p-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="page-eyebrow flex items-center gap-1.5"><Share2 size={13} /> Pilot sales kit</p>
            <h2 className="display-font mt-1 text-3xl text-ink">Send a personalized client demo</h2>
            <p className="mt-1.5 max-w-2xl text-sm text-muted">
              Generate a branded, interactive sandbox link tailored to a prospective clinic or business owner—zero AI API cost and ready to share directly on WhatsApp.
            </p>
          </div>
        </div>

        <form onSubmit={createDemoLink} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-semibold text-ink">
            Prospect name
            <input
              value={prospectName}
              onChange={(e) => setProspectName(e.target.value)}
              placeholder="Dr. Sana Tariq"
              className="ui-field mt-1.5 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-ink">
            Prospect clinic / brand
            <input
              value={prospectBusinessName}
              onChange={(e) => setProspectBusinessName(e.target.value)}
              placeholder="Glow Aesthetic Clinic DHA"
              className="ui-field mt-1.5 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-ink">
            Prospect WhatsApp (optional)
            <input
              value={prospectPhone}
              onChange={(e) => setProspectPhone(e.target.value)}
              placeholder="923001234567"
              className="ui-field mt-1.5 text-sm font-normal"
            />
          </label>
          <div>
            <Select
              label="Demo language"
              value={demoLanguage}
              onChange={setDemoLanguage}
              options={[
                { value: 'roman_urdu', label: 'Roman Urdu' },
                { value: 'english', label: 'English' },
                { value: 'urdu', label: 'Urdu' },
              ]}
            />
          </div>
          <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
            {demoError ? <p className="text-xs text-red-700">{demoError}</p> : <p className="text-xs text-subtle">Links expire automatically in 7 days and use safe preview mode ($0 API spend).</p>}
            <button type="submit" disabled={creatingDemo} className="ui-button-primary shrink-0">
              <Sparkles size={15} />{creatingDemo ? 'Creating…' : 'Create demo link'}
            </button>
          </div>
        </form>

        {demoLinks.length > 0 && (
          <div className="mt-6 space-y-3 border-t border-line pt-5">
            {demoLinks.map((demo) => (
              <div
                key={demo.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface-subtle/60 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">
                      {demo.prospectBusinessName || business.name}
                    </span>
                    {demo.prospectName && (
                      <span className="text-xs text-muted">for {demo.prospectName}</span>
                    )}
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold capitalize text-brand">
                      {(demo.language || 'english').replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {demo.viewCount} views · {demo.messageCount} test messages · expires{' '}
                    {new Date(demo.expiresAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyDemoLink(demo.token)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle"
                  >
                    {copiedToken === demo.token ? <Check size={13} className="text-brand" /> : <Copy size={13} />}
                    {copiedToken === demo.token ? 'Copied' : 'Copy link'}
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(demo)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
                  >
                    <MessageCircle size={13} />Send on WhatsApp
                  </a>
                  <Link
                    href={`/demo/${demo.token}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
                  >
                    <ExternalLink size={13} />Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => void revokeDemoLink(demo.id)}
                    aria-label="Revoke demo link"
                    className="rounded-full p-2 text-[#a64e3b] hover:bg-[#faece7]"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function TestAssistantSkeleton() { return <div className="mx-auto max-w-5xl"><div className="h-5 w-44 animate-pulse rounded bg-line" /><div className="mt-3 h-12 max-w-md animate-pulse rounded-xl bg-line" /><div className="mt-8 h-[590px] animate-pulse rounded-3xl bg-white card-shadow" /></div> }

function EmptyState({ onTry }: { onTry: (message: string) => void }) {
  const examples = ['What are your opening hours?', 'Aap kahan located hain?', 'Mujhe appointment chahiye']
  return <div className="mx-auto max-w-lg pt-20 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><FlaskConical /></span><h2 className="mt-5 text-xl font-semibold">Start a customer conversation</h2><p className="mt-2 text-sm leading-6 text-muted">Preview mode works without an AI key and only uses facts saved in Business Setup.</p><div className="mt-6 flex flex-wrap justify-center gap-2">{examples.map((example) => <button key={example} onClick={() => onTry(example)} className="rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-[#52605a]">{example}</button>)}</div></div>
}
