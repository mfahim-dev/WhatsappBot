'use client'

import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import { ACTIVE_BUSINESS_EVENT, getActiveBusinessId, resolveActiveBusiness } from '@/lib/activeBusiness'
import type { BusinessDashboardSummary } from '@shared/types'

let cachedBusinesses: BusinessDashboardSummary[] | null = null
let fetchPromise: Promise<BusinessDashboardSummary[]> | null = null
let cacheTimestamp = 0
let cacheGeneration = 0
const CACHE_TTL_MS = 60_000

export function clearBusinessSelectionCache() {
  cacheGeneration += 1
  cachedBusinesses = null
  fetchPromise = null
  cacheTimestamp = 0
}

async function fetchBusinessesCached(force = false): Promise<BusinessDashboardSummary[]> {
  const now = Date.now()
  if (!force && cachedBusinesses && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedBusinesses
  }
  if (!fetchPromise) {
    const requestGeneration = cacheGeneration
    const request = api
      .get('/businesses')
      .then((res: any) => {
        const items = (res.data || []) as BusinessDashboardSummary[]
        if (requestGeneration === cacheGeneration) {
          cachedBusinesses = items
          cacheTimestamp = Date.now()
        }
        return items
      })
      .finally(() => {
        if (fetchPromise === request) fetchPromise = null
      })
    fetchPromise = request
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
    let isMounted = true
    fetchBusinessesCached()
      .then((items) => {
        if (!isMounted) return
        setBusinesses(items)
        const resolved = resolveActiveBusiness(items)?.id || ''
        setBusinessId(resolved)
        setLoading(false)
      })
      .catch(() => {
        if (isMounted) setLoading(false)
      })

    const changed = () => setBusinessId(getActiveBusinessId())
    window.addEventListener(ACTIVE_BUSINESS_EVENT, changed)
    return () => {
      isMounted = false
      window.removeEventListener(ACTIVE_BUSINESS_EVENT, changed)
    }
  }, [])

  return {
    businesses,
    businessId,
    business: businesses.find((item) => item.id === businessId) || null,
    loading,
    reloadBusinesses: () => load(true),
  }
}
