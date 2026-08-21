'use client'

import * as Sentry from '@sentry/nextjs'
import Link from 'next/link'
import { useEffect } from 'react'

export default function ErrorPage({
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
    <main className="grid min-h-screen place-items-center bg-[#f7f4ed] px-6">
      <section className="surface-shadow max-w-lg rounded-[2rem] border border-white bg-white p-8 text-center sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[.18em] text-[#b65e48]">Unexpected error</p>
        <h1 className="display-font mt-4 text-4xl">Something went wrong.</h1>
        <p className="mt-4 leading-7 text-[#66716d]">The problem has been recorded. Try the page again, or return home if it continues.</p>
        {error.digest && <p className="mt-3 text-xs text-[#8a9490]">Reference: {error.digest}</p>}
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button type="button" onClick={() => retry()} className="rounded-full bg-[#174b3a] px-6 py-3 font-semibold text-white">Try again</button>
          <Link href="/" className="rounded-full border border-[#cbd3ce] px-6 py-3 font-semibold text-[#314039]">Return home</Link>
        </div>
      </section>
    </main>
  )
}
