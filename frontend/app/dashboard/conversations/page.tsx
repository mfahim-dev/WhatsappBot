'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { Bot, CalendarCheck, FileText, MessageCircle, PauseCircle, PlayCircle, Search, Send, UserRound } from 'lucide-react'
import api from '@/lib/api'
import type { Conversation } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { useInboxEvents } from '@/hooks/useInboxEvents'
import { TemplatePickerModal } from '@/components/conversations/TemplatePickerModal'
import { peekQuery, queryOnce } from '@/lib/queryCache'

export default function ConversationsPage() {
  const { businessId, loading: businessLoading } = useBusinessSelection()
  const [items, setItems] = useState<Conversation[]>([])
  const [selected, setSelected] = useState<Conversation | null>(null)
  const [loading, setLoading] = useState(true)
  const [conversationLoading, setConversationLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'all' | 'leads' | 'takeover'>('all')
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [templateModalOpen, setTemplateModalOpen] = useState(false)
  const inboxDebounceRef = useRef<NodeJS.Timeout | null>(null)

  const loadConversation = async (id: string, force = false) => {
    const key = `conversation:${id}`
    const cached = peekQuery<Conversation>(key)
    if (cached) setSelected(cached)
    else setConversationLoading(true)
    try {
      const conversation = await queryOnce(key, async () => {
        const response: any = await api.get(`/conversations/${id}`)
        return response.data as Conversation
      }, 8_000, force)
      setSelected(conversation)
    } catch (err) {
      console.error('Failed to load conversation:', err)
    } finally { setConversationLoading(false) }
  }
  const loadInbox = async (force = false) => {
    if (!businessId) return
    try {
      const conversations = await queryOnce(`inbox:${businessId}`, async () => {
        const response: any = await api.get(`/conversations/business/${businessId}`)
        return (response.data?.data || []) as Conversation[]
      }, 8_000, force)
      setItems(conversations)
      if (selected && conversations.some((item: Conversation) => item.id === selected.id)) {
        void loadConversation(selected.id, force)
      }
    } catch (err) {
      console.error('Failed to load inbox:', err)
    }
  }

  useInboxEvents(businessId, () => {
    if (inboxDebounceRef.current) clearTimeout(inboxDebounceRef.current)
    inboxDebounceRef.current = setTimeout(() => {
      void loadInbox(true)
    }, 250)
  })

  useEffect(() => {
    const load = async () => {
      if (!businessId) { if (!businessLoading) setLoading(false); return }
      const key = `inbox:${businessId}`
      const cached = peekQuery<Conversation[]>(key)
      if (cached) { setItems(cached); setLoading(false) }
      const conversations = await queryOnce(key, async () => {
        const response: any = await api.get(`/conversations/business/${businessId}`)
        return (response.data?.data || []) as Conversation[]
      }, 8_000)
      setItems(conversations)
      const requested = new URLSearchParams(window.location.search).get('conversation')
      if (requested && conversations.some((item: Conversation) => item.id === requested)) void loadConversation(requested)
      else if (conversations[0]) void loadConversation(conversations[0].id)
      setLoading(false)
    }
    load().catch(() => setLoading(false))
  }, [businessId, businessLoading])

  const toggleTakeover = async () => {
    if (!selected) return
    const enabled = !selected.isHumanTakeover
    setSelected({ ...selected, isHumanTakeover: enabled })
    setItems((current) => current.map((item) => item.id === selected.id ? { ...item, isHumanTakeover: enabled } : item))
    await api.patch(`/conversations/${selected.id}/takeover`, { enabled })
  }
  const sendReply = async (event: FormEvent) => {
    event.preventDefault(); if (!selected || !reply.trim() || sending) return
    const text = reply.trim()
    setSending(true)
    setReply('')
    const tempMsg: any = {
      id: `temp-${Date.now()}`,
      role: 'assistant',
      content: text,
      deliveryStatus: 'sent',
      createdAt: new Date().toISOString(),
      failureReason: null,
    }
    setSelected((prev) => prev ? { ...prev, isHumanTakeover: true, messageHistory: [...prev.messageHistory, tempMsg] } : null)
    try {
      await api.post(`/conversations/${selected.id}/reply`, { message: text })
      await loadConversation(selected.id, true)
    } finally { setSending(false) }
  }

  const filtered = items.filter((item) => {
    const matchesSearch = `${item.customerName} ${item.customerPhoneNumber}`.toLowerCase().includes(query.toLowerCase())
    const matchesView = view === 'all' || (view === 'leads' && item.appointmentRequested) || (view === 'takeover' && item.isHumanTakeover)
    return matchesSearch && matchesView
  })
  if (loading) return <div className="mx-auto max-w-6xl animate-pulse"><div className="h-12 w-64 rounded-xl bg-[#e1e5e1]" /><div className="mt-8 h-[650px] rounded-3xl bg-white" /></div>
  if (!businessId) return <EmptyState />

  return (
    <div className="mx-auto max-w-6xl">
      <div><p className="page-eyebrow">Customer inbox</p><h1 className="page-title mt-2 text-4xl sm:text-5xl">Conversations</h1></div>
      <div className="mt-6 overflow-hidden rounded-3xl border border-line bg-white card-shadow sm:mt-8 lg:grid lg:h-[680px] lg:grid-cols-[340px_1fr]">
        <aside className="border-b border-line lg:border-b-0 lg:border-r">
          <div className="space-y-3 p-4"><label className="flex items-center gap-2 rounded-xl bg-surface-subtle px-3 py-3 text-subtle"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customers" className="w-full bg-transparent text-sm text-ink outline-none" /></label><div className="flex gap-2">{(['all', 'leads', 'takeover'] as const).map((option) => <button key={option} onClick={() => setView(option)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold capitalize ${view === option ? 'bg-brand text-white' : 'bg-surface-subtle text-muted'}`}>{option}</button>)}</div></div>
          <div className="max-h-[300px] overflow-y-auto lg:max-h-[610px]">
            {filtered.length === 0 ? <p className="px-6 py-12 text-center text-sm text-muted">No conversations yet. Send a test message after connecting WhatsApp.</p> : filtered.map((conversation) => {
              const last = conversation.messageHistory?.[0]
              return <button key={conversation.id} onClick={() => loadConversation(conversation.id)} className={`w-full border-t border-line px-5 py-4 text-left transition hover:bg-surface-subtle ${selected?.id === conversation.id ? 'bg-brand-soft' : ''}`}><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e1ebe5] text-brand"><UserRound size={17} /></span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="truncate font-semibold">{conversation.customerName || `+${conversation.customerPhoneNumber}`}</p>{conversation.isHumanTakeover && <span className="h-2 w-2 rounded-full bg-accent" />}</div><p className="mt-1 truncate text-sm text-muted">{last?.content || 'No preview available'}</p></div></div></button>
            })}
          </div>
        </aside>

        {conversationLoading && !selected ? <div className="hidden animate-pulse bg-surface-subtle lg:block" /> : selected ? <section className="flex min-h-[520px] flex-col sm:min-h-[560px]">
          <header className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div><div className="flex items-center gap-2"><h2 className="font-semibold">{selected.customerName || `+${selected.customerPhoneNumber}`}</h2>{selected.appointmentRequested && <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-1 text-[11px] font-semibold text-[#a65540]"><CalendarCheck size={12} />Lead</span>}</div><p className="mt-1 text-xs text-subtle">+{selected.customerPhoneNumber}</p></div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
              <a
                href={`/dashboard/appointments?book=1&name=${encodeURIComponent(selected.customerName || '')}&phone=${encodeURIComponent(selected.customerPhoneNumber)}&conversationId=${encodeURIComponent(selected.id)}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-subtle sm:flex-none"
              >
                <CalendarCheck size={14} className="text-brand" /> Book slot
              </a>
              <button onClick={() => setTemplateModalOpen(true)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-subtle sm:flex-none"><FileText size={14} className="text-brand" /> Send template</button>
              <button onClick={toggleTakeover} className={`inline-flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold sm:flex-none ${selected.isHumanTakeover ? 'bg-[#e6f0ea] text-brand-mid' : 'bg-[#f7e9e4] text-[#9d4b38]'}`}>{selected.isHumanTakeover ? <PlayCircle size={15} /> : <PauseCircle size={15} />}{selected.isHumanTakeover ? 'Resume assistant' : 'Take over'}</button>
            </div>
          </header>
          <div className="flex-1 space-y-4 overflow-y-auto bg-surface-subtle p-5 sm:p-7">
            {selected.messageHistory.map((message) => <div key={message.id} className={`flex gap-2 ${message.role === 'assistant' ? 'justify-end' : 'justify-start'}`}>{message.role === 'assistant' && <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Bot size={13} /></span>}<div className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'assistant' ? 'rounded-tr-sm bg-brand-soft text-brand-dark' : 'rounded-tl-sm bg-white card-shadow'}`}><p>{message.content}</p><p className="mt-1 flex justify-end gap-1 text-[10px] opacity-55"><span>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>{message.role === 'assistant' && <DeliveryStatus status={message.deliveryStatus} failureReason={message.failureReason} />}</p></div></div>)}
          </div>
          <form onSubmit={sendReply} className="border-t border-line bg-white p-4"><div className="flex items-center gap-2 rounded-2xl border border-line p-2 pl-4"><input value={reply} maxLength={1000} onChange={(e) => setReply(e.target.value)} placeholder="Reply as staff…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /><button disabled={sending || !reply.trim()} className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-white disabled:opacity-40" aria-label="Send reply"><Send size={16} /></button></div><p className="mt-2 px-2 text-[11px] text-subtle">{selected.customerPhoneNumber === 'simulator-customer' ? 'Test reply: saved to this inbox without sending WhatsApp.' : 'Sending a staff reply keeps human takeover enabled.'}</p></form>
        </section> : <div className="hidden place-items-center text-sm text-subtle lg:grid">Choose a conversation</div>}
      </div>

      {selected && businessId && (
        <TemplatePickerModal
          isOpen={templateModalOpen}
          businessId={businessId}
          customerPhone={selected.customerPhoneNumber}
          customerName={selected.customerName}
          onClose={() => setTemplateModalOpen(false)}
          onSent={async () => {
            await loadConversation(selected.id, true)
            await loadInbox(true)
          }}
        />
      )}
    </div>
  )
}

function EmptyState() { return <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 text-center card-shadow"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e1ece5] text-brand"><MessageCircle /></span><h1 className="page-title mt-5 text-4xl">Set up your business first</h1><p className="mt-3 text-muted">Conversations will appear here after the assistant is created and WhatsApp is connected.</p><a href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-white">Open business setup</a></div> }
function DeliveryStatus({ status, failureReason }: { status: string; failureReason: string | null }) { const marks: Record<string, string> = { pending: '◷', sent: '✓', delivered: '✓✓', read: '✓✓', failed: '!' }; return <span title={failureReason || status} className={status === 'read' ? 'font-bold text-[#2585a6]' : status === 'failed' ? 'font-bold text-red-600' : ''}>{marks[status] || ''}</span> }
