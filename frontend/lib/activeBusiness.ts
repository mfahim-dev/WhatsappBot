export const ACTIVE_BUSINESS_KEY = 'wa_active_business_id'
export const ACTIVE_BUSINESS_EVENT = 'active-business-changed'

export function getActiveBusinessId(): string {
  return typeof window === 'undefined' ? '' : window.localStorage.getItem(ACTIVE_BUSINESS_KEY) || ''
}

export function setActiveBusinessId(id: string): void {
  window.localStorage.setItem(ACTIVE_BUSINESS_KEY, id)
  window.dispatchEvent(new CustomEvent(ACTIVE_BUSINESS_EVENT, { detail: id }))
}

export function resolveActiveBusiness<T extends { id: string }>(businesses: T[]): T | null {
  if (businesses.length === 0) return null
  const activeId = getActiveBusinessId()
  const business = businesses.find((item) => item.id === activeId) || businesses[0]
  if (business.id !== activeId) setActiveBusinessId(business.id)
  return business
}
