import { beforeEach, describe, expect, it } from 'vitest'
import { ACTIVE_BUSINESS_KEY, getActiveBusinessId, resolveActiveBusiness, setActiveBusinessId } from './activeBusiness'

describe('active business selection', () => {
  beforeEach(() => localStorage.clear())

  it('persists and returns an explicit business selection', () => {
    setActiveBusinessId('branch-2')
    expect(getActiveBusinessId()).toBe('branch-2')
  })

  it('falls back to the first available business and persists it', () => {
    expect(resolveActiveBusiness([{ id: 'branch-1' }, { id: 'branch-2' }])).toEqual({ id: 'branch-1' })
    expect(localStorage.getItem(ACTIVE_BUSINESS_KEY)).toBe('branch-1')
  })

  it('resolves a previously selected branch', () => {
    localStorage.setItem(ACTIVE_BUSINESS_KEY, 'branch-2')
    expect(resolveActiveBusiness([{ id: 'branch-1' }, { id: 'branch-2' }])?.id).toBe('branch-2')
  })
})
