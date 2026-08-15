'use client'

import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import { ACTIVE_BUSINESS_EVENT, getActiveBusinessId, resolveActiveBusiness } from '@/lib/activeBusiness'
import type { BusinessDashboardSummary } from '@shared/types'

export function useBusinessSelection() {
  const [businesses, setBusinesses] = useState<BusinessDashboardSummary[]>([])
  const [businessId, setBusinessId] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const response: any = await api.get('/businesses')
    const items = (response.data || []) as BusinessDashboardSummary[]
    setBusinesses(items)
    setBusinessId(resolveActiveBusiness(items)?.id || '')
    setLoading(false)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void load().catch(() => setLoading(false)), 0)
    const changed = () => setBusinessId(getActiveBusinessId())
    window.addEventListener(ACTIVE_BUSINESS_EVENT, changed)
    return () => { window.clearTimeout(timer); window.removeEventListener(ACTIVE_BUSINESS_EVENT, changed) }
  }, [load])

  return { businesses, businessId, business: businesses.find((item) => item.id === businessId) || null, loading, reloadBusinesses: load }
}
