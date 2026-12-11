'use client'

import { useEffect, useRef } from 'react'

export interface InboxEventPayload {
  type: string
  businessId: string
  data?: any
}

export type InboxEventHandler = (event: InboxEventPayload) => void

export interface InboxEventsOptions {
  onEvent?: InboxEventHandler
  onMessage?: (data?: any) => void
  onLead?: (data?: any) => void
  onTakeover?: (data?: any) => void
  onStatus?: (data?: any) => void
  onAppointment?: (data?: any) => void
  onReminder?: (data?: any) => void
  onOrder?: (data?: any) => void
}

export function useInboxEvents(
  businessId: string | null | undefined,
  handlerOrOptions?: InboxEventHandler | InboxEventsOptions
) {
  const handlerRef = useRef(handlerOrOptions)

  useEffect(() => {
    handlerRef.current = handlerOrOptions
  })

  useEffect(() => {
    if (!businessId) return

    const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'
    const eventUrl = `${base}/events/${businessId}`
    const source = new EventSource(eventUrl, { withCredentials: true })

    let lastEventKey = ''
    let lastEventTime = 0

    const dispatch = (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as InboxEventPayload
        if (!parsed || !parsed.type || parsed.type === 'connected') return

        // Deduplicate events that arrive via both onmessage and addEventListener within 100ms
        const eventKey = `${parsed.type}:${JSON.stringify(parsed.data || {})}`
        const now = Date.now()
        if (eventKey === lastEventKey && now - lastEventTime < 150) {
          return
        }
        lastEventKey = eventKey
        lastEventTime = now

        const handler = handlerRef.current
        if (!handler) return

        if (typeof handler === 'function') {
          handler(parsed)
          return
        }

        handler.onEvent?.(parsed)

        if (parsed.type === 'new_message' || parsed.type === 'conversation.updated') {
          handler.onMessage?.(parsed.data)
        }
        if (parsed.type === 'new_lead' || parsed.type === 'lead.updated') {
          handler.onLead?.(parsed.data)
        }
        if (parsed.type === 'takeover_updated') {
          handler.onTakeover?.(parsed.data)
        }
        if (parsed.type === 'message.status') {
          handler.onStatus?.(parsed.data)
        }
        if (parsed.type === 'appointment.updated') {
          handler.onAppointment?.(parsed.data)
        }
        if (parsed.type === 'reminder.updated') {
          handler.onReminder?.(parsed.data)
        }
        if (parsed.type === 'order.updated') {
          handler.onOrder?.(parsed.data)
        }
      } catch {
        // Ignore unparseable frames (like heartbeats)
      }
    }

    source.onmessage = (event) => {
      dispatch(event.data)
    }

    const namedEvents = [
      'new_message',
      'new_lead',
      'takeover_updated',
      'conversation.updated',
      'lead.updated',
      'appointment.updated',
      'reminder.updated',
      'order.updated',
      'message.status',
    ]

    const handleNamed = (event: MessageEvent) => {
      dispatch(event.data)
    }

    for (const name of namedEvents) {
      source.addEventListener(name, handleNamed as EventListener)
    }

    return () => {
      for (const name of namedEvents) {
        source.removeEventListener(name, handleNamed as EventListener)
      }
      source.close()
    }
  }, [businessId])
}
