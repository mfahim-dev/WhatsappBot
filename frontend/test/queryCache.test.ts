import { beforeEach, describe, expect, it } from 'vitest'
import { clearQueryCache, peekQuery, queryOnce, setQueryData } from '@/lib/queryCache'

describe('tenant query cache lifecycle', () => {
  beforeEach(() => clearQueryCache())

  it('clears sensitive cached values and in-flight results on session changes', async () => {
    setQueryData('conversation:tenant-a', { secret: 'customer message' })
    expect(peekQuery('conversation:tenant-a')).toEqual({ secret: 'customer message' })
    clearQueryCache()
    expect(peekQuery('conversation:tenant-a')).toBeUndefined()
    await expect(queryOnce('conversation:tenant-a', async () => ({ secret: 'tenant-b' }))).resolves.toEqual({ secret: 'tenant-b' })
  })

  it('does not repopulate the cache when a prior tenant request resolves after logout', async () => {
    let resolveRequest!: (value: { secret: string }) => void
    const pending = queryOnce('conversation:tenant-a', () => new Promise((resolve) => { resolveRequest = resolve }))
    clearQueryCache()
    resolveRequest({ secret: 'tenant-a' })
    await pending
    expect(peekQuery('conversation:tenant-a')).toBeUndefined()
  })
})
