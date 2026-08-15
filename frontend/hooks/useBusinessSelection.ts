'use client'

import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import { ACTIVE_BUSINESS_EVENT, getActiveBusinessId, resolveActiveBusiness } from '@/lib/activeBusiness'
import type { BusinessDashboardSummary } from '@shared/types'

let cachedBusinesses: BusinessDashboardSummary[] | null = null
let fetchPromise: Promise<BusinessDashboardSummary[]> | null = null
let cacheTimestamp = 0
const CACHE_TTL_MS = 5000

async function fetchBusinessesCached(force = false): Promise<BusinessDashboardSummary[]> {
  const now = Date.now()
  if (!force && cachedBusinesses && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedBusinesses
  }
  if (!fetchPromise) {
    fetchPromise = api
      .get('/businesses')
      .then((res: any) => {
        const items = (res.data || []) as BusinessDashboardSummary[]
        cachedBusinesses = items
        cacheTimestamp = Date.now()
        return items
      })
      .finally(() => {
        fetchPromise = null
      })
  }
  return fetchPromise
}

export function useBusinessSelection() {
  const [businesses, setBusinesses] = useState<BusinessDashboardSummary[]>(cachedBusinesses || [])
  const [businessId, setBusinessId] = useState(getActiveBusinessId())
  const [loading, setLoading] = useState(!cachedBusinesses)

  const load = useCallback(async (force = false) => {
    try {
      const items = await fetchBusinessesCached(force)
      setBusinesses(items)
      const resolved = resolveActiveBusiness(items)?.id || ''
      setBusinessId(resolved)
    } catch {
      // Fallback gracefully
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const changed = () => setBusinessId(getActiveBusinessId())
    window.addEventListener(ACTIVE_BUSINESS_EVENT, changed)
    return () => {
      window.removeEventListener(ACTIVE_BUSINESS_EVENT, changed)
    }
  }, [load])

  return {
    businesses,
    businessId,
    business: businesses.find((item) => item.id === businessId) || null,
    loading,
    reloadBusinesses: () => load(true),
  }
}
