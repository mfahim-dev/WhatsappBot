'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bot, CircleDollarSign, FlaskConical, RotateCcw, Send, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import api from '@/lib/api'
import type { AiProviderStatus, Message, PublicBusiness } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'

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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const load = async () => {
      if (!businessId || !selectedBusiness) return
      const status: any = await api.get('/simulator/status')
      setAiStatus(status.data)
      const selected = selectedBusiness
      setBusiness(selected)
      if (!selected) return
      const conversations: any = await api.get(`/conversations/business/${selected.id}`)
      const simulator = conversations.data?.data?.find((item: any) => item.customerPhoneNumber === 'simulator-customer')
      if (simulator) {
        setConversationId(simulator.id)
        const detail: any = await api.get(`/conversations/${simulator.id}`)
        setMessages(detail.data.messageHistory)
      }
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
    } catch (err: any) {
      setMessages((current) => current.filter((item) => item.id !== temporary.id))
      setMessage(text)
      setError(err?.error?.message || err?.message || 'The message could not be processed.')
    } finally { setSending(false) }
  }

  const reset = async () => {
    if (!business || !conversationId) return
    await api.delete(`/simulator/conversation/${business.id}`)
    setConversationId(''); setMessages([]); setMode(''); setError('')
  }

  if (loading) return <div className="mx-auto h-96 max-w-4xl animate-pulse rounded-[2rem] bg-white" />
  if (!business) return <div className="mx-auto max-w-2xl rounded-[2rem] bg-white p-10 text-center shadow-sm"><FlaskConical className="mx-auto text-[#174b3a]" /><h1 className="display-font mt-5 text-4xl">Create your business first</h1><p className="mt-3 text-[#6d7873]">The simulator uses your saved business information to answer test questions.</p><Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-[#174b3a] px-6 py-3 font-semibold text-white">Open Business Setup</Link></div>

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-[#73807a]">Private testing workspace</p><h1 className="display-font mt-1 text-4xl sm:text-5xl">Test your assistant</h1><p className="mt-3 max-w-2xl leading-7 text-[#6d7873]">Ask questions as a customer. Messages are saved to Conversations, and booking intent creates a test lead.</p></div>
        {conversationId && <button onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-full border border-[#d4dad5] bg-white px-5 py-3 text-sm font-semibold"><RotateCcw size={16} />Reset test</button>}
      </div>

      {aiStatus && <div className="mt-6 grid gap-3 sm:grid-cols-2"><div className="flex items-start gap-3 rounded-2xl border border-[#d9e5dd] bg-[#edf5f0] px-5 py-4"><ShieldCheck className="mt-0.5 shrink-0 text-[#2f7358]" size={19} /><div><p className="text-sm font-semibold">{aiStatus.provider}</p><p className="mt-1 text-xs leading-5 text-[#617069]">{aiStatus.mode === 'preview' ? 'Uses saved business facts with multilingual safety rules. No paid AI calls.' : `Live model: ${aiStatus.model}`}</p></div></div><div className="flex items-start gap-3 rounded-2xl border border-[#e5e0d6] bg-[#faf6ed] px-5 py-4"><CircleDollarSign className="mt-0.5 shrink-0 text-[#9a6b30]" size={19} /><div><p className="text-sm font-semibold">{aiStatus.mode === 'preview' ? '$0 API cost' : 'Usage-based API cost'}</p><p className="mt-1 text-xs leading-5 text-[#746a5d]">{aiStatus.mode === 'preview' ? 'You can complete Phase 4 testing for free.' : `$${aiStatus.inputUsdPerMillionTokens}/M input · $${aiStatus.outputUsdPerMillionTokens}/M output tokens`}</p></div></div></div>}

      <section className="mt-8 overflow-hidden rounded-[2rem] bg-white shadow-sm">
        <header className="flex items-center gap-3 border-b border-[#e7ebe8] px-5 py-4 sm:px-7"><span className="grid h-11 w-11 place-items-center rounded-full bg-[#e4efe8] text-[#174b3a]"><Bot size={19} /></span><div><p className="font-semibold">{business.assistantName || 'Business Assistant'}</p><p className="text-xs text-[#7d8883]">Testing {business.name}</p></div>{mode && <span className="ml-auto rounded-full bg-[#edf3ef] px-3 py-1 text-xs font-semibold capitalize text-[#35624f]">{mode === 'preview' ? 'Preview mode' : `${mode} mode`}</span>}</header>
        <div className="h-[480px] overflow-y-auto bg-[#f7f7f3] px-4 py-6 sm:px-7">
          {messages.length === 0 ? <EmptyState onTry={setMessage} /> : <div className="space-y-4">{messages.map((item) => <div key={item.id} className={`flex gap-3 ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}>{item.role === 'assistant' && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#174b3a] text-white"><Sparkles size={14} /></span>}<div className={`max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-6 ${item.role === 'user' ? 'rounded-br-md bg-[#d9eee2] text-[#19382d]' : 'rounded-bl-md bg-white text-[#38443f] shadow-sm'}`}>{item.content}</div>{item.role === 'user' && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e4e7e3] text-[#5c6963]"><UserRound size={14} /></span>}</div>)}</div>}
          {sending && <p className="mt-4 text-sm text-[#7d8883]">Assistant is thinking…</p>}
          <div ref={bottomRef} />
        </div>
        {error && <div className="border-t border-red-100 bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
        <form onSubmit={send} className="border-t border-[#e7ebe8] p-4 sm:p-5"><div className="flex items-center gap-3 rounded-2xl border border-[#d9dedb] px-4 py-2"><input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ask about services, prices, hours, location or booking…" maxLength={1000} className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" /><button disabled={sending || !message.trim()} className="grid h-10 w-10 place-items-center rounded-xl bg-[#174b3a] text-white disabled:opacity-40" aria-label="Send test message"><Send size={16} /></button></div></form>
      </section>
    </div>
  )
}

function EmptyState({ onTry }: { onTry: (message: string) => void }) {
  const examples = ['What are your opening hours?', 'Aap kahan located hain?', 'Mujhe appointment chahiye']
  return <div className="mx-auto max-w-lg pt-20 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e2eee7] text-[#174b3a]"><FlaskConical /></span><h2 className="mt-5 text-xl font-semibold">Start a customer conversation</h2><p className="mt-2 text-sm leading-6 text-[#78827e]">Preview mode works without an AI key and only uses facts saved in Business Setup.</p><div className="mt-6 flex flex-wrap justify-center gap-2">{examples.map((example) => <button key={example} onClick={() => onTry(example)} className="rounded-full border border-[#d7ddd8] bg-white px-4 py-2 text-xs font-medium text-[#52605a]">{example}</button>)}</div></div>
}
