'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#f7f4ed', color: '#17201d', fontFamily: 'system-ui, sans-serif' }}>
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
          <section style={{ maxWidth: 520, borderRadius: 28, background: 'white', padding: 40, textAlign: 'center' }}>
            <h1>Something went wrong.</h1>
            <p>We recorded the problem. Please try again.</p>
            {error.digest && <p style={{ fontSize: 12, color: '#68736f' }}>Reference: {error.digest}</p>}
            <button type="button" onClick={() => retry()} style={{ border: 0, borderRadius: 999, background: '#174b3a', color: 'white', padding: '12px 24px', fontWeight: 600 }}>Try again</button>
          </section>
        </main>
      </body>
    </html>
  )
}
