'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bot, CircleDollarSign, FlaskConical, RotateCcw, Send, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import api from '@/lib/api'
import type { AiProviderStatus, Message, PublicBusiness } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { invalidateQueries, peekQuery, queryOnce, setQueryData } from '@/lib/queryCache'

type SimulatorBusiness = Pick<PublicBusiness, 'id' | 'name' | 'assistantName'>
type SimulatorMessage = Pick<Message, 'id' | 'role' | 'content'>

export default function TestAssistantPage() {
  const { business: selectedBusiness, businessId } = useBusinessSelection()
  const [business, setBusiness] = useState<SimulatorBusiness | null>(null)
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState<SimulatorMessage[]>([])
  const [message, setMessage] = useState('')
  const [aiStatus, setAiStatus] = useState<AiProviderStatus | null>(null)
  const [mode, setMode] = useState<'ai' | 'preview' | 'handoff' | ''>('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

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
      setQueryData(`simulator:${business.id}`, { status: aiStatus, business, conversation: detail.data })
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

  if (loading) return <TestAssistantSkeleton />
  if (!business) return <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 text-center card-shadow"><FlaskConical className="mx-auto text-brand" /><h1 className="page-title mt-5 text-4xl">Create your business first</h1><p className="mt-3 text-muted">The simulator uses your saved business information to answer test questions.</p><Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-white">Open Business Setup</Link></div>

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="page-eyebrow">Private testing workspace</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Test your assistant</h1><p className="page-copy mt-3 max-w-2xl">Ask questions as a customer. Messages are saved to Conversations, and booking intent creates a test lead.</p></div>
        {conversationId && <button onClick={reset} className="ui-button-secondary"><RotateCcw size={16} />Reset test</button>}
      </div>

      {aiStatus && <div className="mt-6 grid gap-3 sm:grid-cols-2"><div className="flex items-start gap-3 rounded-2xl border border-[#d9e5dd] bg-brand-soft px-5 py-4"><ShieldCheck className="mt-0.5 shrink-0 text-brand-mid" size={19} /><div><p className="text-sm font-semibold">{aiStatus.provider}</p><p className="mt-1 text-xs leading-5 text-[#617069]">{aiStatus.mode === 'preview' ? 'Uses saved business facts with multilingual safety rules. No paid AI calls.' : `Live model: ${aiStatus.model}`}</p></div></div><div className="flex items-start gap-3 rounded-2xl border border-[#e5e0d6] bg-[#faf6ed] px-5 py-4"><CircleDollarSign className="mt-0.5 shrink-0 text-[#9a6b30]" size={19} /><div><p className="text-sm font-semibold">{aiStatus.mode === 'preview' ? '$0 API cost' : 'Usage-based API cost'}</p><p className="mt-1 text-xs leading-5 text-[#746a5d]">{aiStatus.mode === 'preview' ? 'You can complete Phase 4 testing for free.' : `$${aiStatus.inputUsdPerMillionTokens}/M input · $${aiStatus.outputUsdPerMillionTokens}/M output tokens`}</p></div></div></div>}

      <section className="mt-8 overflow-hidden rounded-3xl bg-white card-shadow">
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
  )
}

function TestAssistantSkeleton() { return <div className="mx-auto max-w-5xl"><div className="h-5 w-44 animate-pulse rounded bg-line" /><div className="mt-3 h-12 max-w-md animate-pulse rounded-xl bg-line" /><div className="mt-8 h-[590px] animate-pulse rounded-3xl bg-white card-shadow" /></div> }

function EmptyState({ onTry }: { onTry: (message: string) => void }) {
  const examples = ['What are your opening hours?', 'Aap kahan located hain?', 'Mujhe appointment chahiye']
  return <div className="mx-auto max-w-lg pt-20 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><FlaskConical /></span><h2 className="mt-5 text-xl font-semibold">Start a customer conversation</h2><p className="mt-2 text-sm leading-6 text-muted">Preview mode works without an AI key and only uses facts saved in Business Setup.</p><div className="mt-6 flex flex-wrap justify-center gap-2">{examples.map((example) => <button key={example} onClick={() => onTry(example)} className="rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-[#52605a]">{example}</button>)}</div></div>
}
