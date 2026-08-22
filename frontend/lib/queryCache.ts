type CacheEntry = {
  value: unknown
  expiresAt: number
}

const cache = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<unknown>>()
let cacheGeneration = 0

export function peekQuery<T>(key: string): T | undefined {
  return cache.get(key)?.value as T | undefined
}

export async function queryOnce<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 15_000,
  force = false,
): Promise<T> {
  const existing = cache.get(key)
  if (!force && existing && existing.expiresAt > Date.now()) return existing.value as T

  const pending = inFlight.get(key)
  if (pending) return pending as Promise<T>

  const requestGeneration = cacheGeneration
  const request = loader()
    .then((value) => {
      if (requestGeneration === cacheGeneration) {
        cache.set(key, { value, expiresAt: Date.now() + ttlMs })
      }
      return value
    })
    .finally(() => inFlight.delete(key))

  inFlight.set(key, request)
  return request
}

export function setQueryData<T>(key: string, value: T, ttlMs = 15_000) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs })
}

export function invalidateQueries(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key)
  }
}

export function clearQueryCache() {
  cacheGeneration += 1
  cache.clear()
  inFlight.clear()
}
