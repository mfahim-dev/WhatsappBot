import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useInboxEvents } from '../hooks/useInboxEvents'

class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  options?: EventSourceInit
  listeners: Record<string, Function[]> = {}
  onmessage: ((event: any) => void) | null = null
  closed = false

  constructor(url: string, options?: EventSourceInit) {
    this.url = url
    this.options = options
    MockEventSource.instances.push(this)
  }

  addEventListener(name: string, cb: Function) {
    if (!this.listeners[name]) this.listeners[name] = []
    this.listeners[name].push(cb)
  }

  removeEventListener(name: string, cb: Function) {
    if (!this.listeners[name]) return
    this.listeners[name] = this.listeners[name].filter((l) => l !== cb)
  }

  emitMessage(data: any) {
    const raw = JSON.stringify(data)
    this.onmessage?.({ data: raw })
  }

  emitNamedEvent(name: string, data: any) {
    const raw = JSON.stringify(data)
    const handlers = this.listeners[name] || []
    for (const h of handlers) {
      h({ data: raw })
    }
  }

  close() {
    this.closed = true
  }
}

describe('useInboxEvents hook', () => {
  beforeEach(() => {
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('connects to SSE endpoint with businessId and withCredentials', () => {
    renderHook(() => useInboxEvents('biz-123'))
    expect(MockEventSource.instances.length).toBe(1)
    const instance = MockEventSource.instances[0]
    expect(instance.url).toContain('/events/biz-123')
    expect(instance.options).toEqual({ withCredentials: true })
  })

  it('does not open EventSource if businessId is empty', () => {
    renderHook(() => useInboxEvents(''))
    expect(MockEventSource.instances.length).toBe(0)
  })

  it('triggers onEvent and onMessage when new_message arrives', () => {
    const onEvent = vi.fn()
    const onMessage = vi.fn()
    renderHook(() =>
      useInboxEvents('biz-123', {
        onEvent,
        onMessage,
      })
    )
    const instance = MockEventSource.instances[0]
    instance.emitMessage({
      type: 'new_message',
      businessId: 'biz-123',
      data: { conversationId: 'conv-1', content: 'Hi there' },
    })

    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'new_message', businessId: 'biz-123' })
    )
    expect(onMessage).toHaveBeenCalledWith({ conversationId: 'conv-1', content: 'Hi there' })
  })

  it('triggers onLead when new_lead event arrives', () => {
    const onLead = vi.fn()
    renderHook(() =>
      useInboxEvents('biz-123', {
        onLead,
      })
    )
    const instance = MockEventSource.instances[0]
    instance.emitNamedEvent('new_lead', {
      type: 'new_lead',
      businessId: 'biz-123',
      data: { conversationId: 'conv-1', leadId: 'lead-1' },
    })

    expect(onLead).toHaveBeenCalledWith({ conversationId: 'conv-1', leadId: 'lead-1' })
  })

  it('supports function shorthand callback', () => {
    const fn = vi.fn()
    renderHook(() => useInboxEvents('biz-123', fn))
    const instance = MockEventSource.instances[0]
    instance.emitMessage({
      type: 'conversation.updated',
      businessId: 'biz-123',
      data: { conversationId: 'conv-99' },
    })

    expect(fn).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'conversation.updated', businessId: 'biz-123' })
    )
  })

  it('triggers onAppointment, onReminder, and onOrder when workflow events arrive', () => {
    const onAppointment = vi.fn()
    const onReminder = vi.fn()
    const onOrder = vi.fn()
    renderHook(() =>
      useInboxEvents('biz-123', {
        onAppointment,
        onReminder,
        onOrder,
      })
    )
    const instance = MockEventSource.instances[0]
    instance.emitNamedEvent('appointment.updated', {
      type: 'appointment.updated',
      businessId: 'biz-123',
      data: { appointmentId: 'appt-1', status: 'confirmed' },
    })
    instance.emitNamedEvent('reminder.updated', {
      type: 'reminder.updated',
      businessId: 'biz-123',
      data: { reminderId: 'rem-1', status: 'sent' },
    })
    instance.emitNamedEvent('order.updated', {
      type: 'order.updated',
      businessId: 'biz-123',
      data: { orderId: 'ord-1', status: 'confirmed' },
    })

    expect(onAppointment).toHaveBeenCalledWith({ appointmentId: 'appt-1', status: 'confirmed' })
    expect(onReminder).toHaveBeenCalledWith({ reminderId: 'rem-1', status: 'sent' })
    expect(onOrder).toHaveBeenCalledWith({ orderId: 'ord-1', status: 'confirmed' })
  })

  it('closes EventSource when unmounted', () => {
    const { unmount } = renderHook(() => useInboxEvents('biz-123'))
    const instance = MockEventSource.instances[0]
    expect(instance.closed).toBe(false)
    unmount()
    expect(instance.closed).toBe(true)
  })
})
