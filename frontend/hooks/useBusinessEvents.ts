'use client'

import { useEffect, useEffectEvent } from 'react'

export function useBusinessEvents(businessId: string, onEvent: () => void) {
  const handleEvent = useEffectEvent(onEvent)

  useEffect(() => {
    if (!businessId) return
    const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'
    const source = new EventSource(`${base}/conversations/business/${businessId}/events`, { withCredentials: true })
    const refresh = () => handleEvent()
    source.addEventListener('conversation.updated', refresh)
    source.addEventListener('lead.updated', refresh)
    source.addEventListener('message.status', refresh)
    return () => source.close()
  }, [businessId])
}
