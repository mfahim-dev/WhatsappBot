'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { Bell, Bot, CalendarClock, Send, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import type { PublicDemoProfile } from '@shared/types'

interface DemoMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  reminderPreview?: string
}

export default function PublicDemoPage() {
  const params = useParams<{ token: string }>()
  const token = params?.token || ''
  const [profile, setProfile] = useState<PublicDemoProfile | null>(null)
  const [messages, setMessages] = useState<DemoMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const nextIdRef = useRef(0)

  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'

  useEffect(() => {
    if (!token) return
    const load = async () => {
      try {
        const res = await fetch(`${apiBase}/demo/${encodeURIComponent(token)}`)
        const json = await res.json()
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || 'This demo link is expired or unavailable.')
        }
        const data = json.data as PublicDemoProfile
        setProfile(data)
        setMessages([
          {
            id: 'welcome',
            role: 'assistant',
            content: data.welcomeMessage,
          },
        ])
      } catch (err: any) {
        setError(err?.message || 'This demo link is no longer available.')
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [apiBase, token])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendMessage = async (text: string, slotStart?: string) => {
    const trimmed = text.trim()
    if (!trimmed || sending || !profile) return
    setSending(true)
    setError('')
    setInput('')

    nextIdRef.current += 1
    const userMsg: DemoMessage = { id: `u-${nextIdRef.current}`, role: 'user', content: trimmed }
    setMessages((prev) => [...prev, userMsg])

    try {
      const res = await fetch(`${apiBase}/demo/${encodeURIComponent(token)}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, slotStart }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Could not process demo message.')
      }
      nextIdRef.current += 1
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${nextIdRef.current}`,
          role: 'assistant',
          content: json.data.reply,
          reminderPreview: json.data.reminderPreview,
        },
      ])
    } catch (err: any) {
      setError(err?.message || 'Could not send message.')
    } finally {
      setSending(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void sendMessage(input)
  }

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-6">
        <div className="w-full max-w-xl animate-pulse rounded-3xl bg-white p-8 card-shadow">
          <div className="h-6 w-48 rounded bg-line" />
          <div className="mt-4 h-96 rounded-2xl bg-surface-subtle" />
        </div>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-6">
        <div className="max-w-md rounded-3xl bg-white p-8 text-center card-shadow">
          <Bot className="mx-auto text-brand" size={32} />
          <h1 className="display-font mt-4 text-3xl text-ink">Demo link unavailable</h1>
          <p className="mt-2 text-sm text-muted">{error || 'This personalized demo link may have expired.'}</p>
          <Link href="/" className="ui-button-primary mt-6">
            Visit WhatsApp Assistant
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#d6e4dc] bg-brand-soft px-4 py-3 text-xs text-brand">
          <span className="flex items-center gap-2 font-semibold">
            <ShieldCheck size={15} />
            Live Interactive WhatsApp Preview for {profile.businessName}
          </span>
          <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold capitalize">
            {profile.language.replace('_', ' ')}
          </span>
        </div>

        <section className="overflow-hidden rounded-3xl bg-white surface-shadow">
          <header className="flex items-center gap-3 bg-brand-deep px-5 py-4 text-white">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15">
              <Bot size={20} />
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{profile.businessName}</p>
              <p className="text-xs text-brand-soft">
                {profile.assistantName} · Online 24/7
              </p>
            </div>
          </header>

          {profile.upcomingSlots.length > 0 && (
            <div className="border-b border-line bg-[#f7faf8] px-4 py-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand">
                <CalendarClock size={13} /> Tap a slot to preview instant booking & 24h reminder
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {profile.upcomingSlots.slice(0, 4).map((slot) => (
                  <button
                    key={slot.start}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(`Book ${slot.label}`, slot.start)}
                    className="rounded-full border border-[#cce0d5] bg-white px-3 py-1 text-xs font-semibold text-brand transition hover:bg-brand-soft disabled:opacity-50"
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="h-[430px] overflow-y-auto bg-[#efeae2] px-4 py-5 sm:px-6">
            <div className="space-y-3.5">
              {messages.map((msg) => (
                <div key={msg.id} className="space-y-2">
                  <div className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'assistant' && (
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-white">
                        <Sparkles size={13} />
                      </span>
                    )}
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-6 shadow-xs ${
                        msg.role === 'user'
                          ? 'rounded-br-sm bg-[#d9fdd3] text-[#111b21]'
                          : 'rounded-bl-sm bg-white text-[#1f2c27]'
                      }`}
                    >
                      {msg.content}
                    </div>
                    {msg.role === 'user' && (
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white text-muted">
                        <UserRound size={13} />
                      </span>
                    )}
                  </div>

                  {msg.reminderPreview && (
                    <div className="ml-9 max-w-[82%] rounded-2xl border border-[#d6e4dc] bg-[#f4faf6] p-3 text-xs text-ink">
                      <p className="flex items-center gap-1.5 font-semibold text-brand">
                        <Bell size={12} /> Automated 24-hour WhatsApp reminder preview
                      </p>
                      <p className="mt-1 leading-5 text-muted">{msg.reminderPreview}</p>
                    </div>
                  )}
                </div>
              ))}
              {sending && <p className="text-xs text-muted">Typing…</p>}
              <div ref={bottomRef} />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-line bg-surface-subtle px-4 py-2.5">
            {profile.samplePrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(prompt)}
                className="rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-ink hover:border-brand-mid disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {error && <div className="bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}

          <form onSubmit={handleSubmit} className="border-t border-line p-3 sm:p-4">
            <div className="flex items-center gap-2 rounded-2xl border border-line bg-white px-3 py-1.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type a customer question…"
                maxLength={600}
                className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send demo message"
                className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white disabled:opacity-40"
              >
                <Send size={15} />
              </button>
            </div>
          </form>
        </section>

        <p className="text-center text-xs text-subtle">
          Powered by WhatsApp Assistant · English, Urdu & Roman Urdu AI with human takeover and automated appointment reminders.
        </p>
      </div>
    </div>
  )
}
