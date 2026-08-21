import type { ReactNode } from 'react'
import { legalConfig } from '@/lib/legal'
import { PublicFooter } from '@/components/layout/PublicFooter'
import { PublicHeader } from '@/components/layout/PublicHeader'

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-8">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-3 space-y-3 leading-7 text-muted">{children}</div>
    </section>
  )
}

export default function LegalPage({
  title,
  summary,
  children,
}: {
  title: string
  summary: string
  children: ReactNode
}) {
  return (
    <div className="min-h-screen bg-canvas">
      <PublicHeader />
      <main>
      <article className="mx-auto max-w-4xl px-6 py-14 sm:py-20">
        <p className="text-sm font-semibold uppercase tracking-[.18em] text-accent">Legal</p>
        <h1 className="page-title mt-4 text-4xl sm:text-6xl">{title}</h1>
        <p className="page-copy mt-5 max-w-3xl text-lg">{summary}</p>
        <p className="mt-4 text-sm text-muted">Effective: {legalConfig.effectiveDate}</p>
        <div className="mt-12 space-y-9">{children}</div>
      </article>
      </main>
      <PublicFooter />
    </div>
  )
}

export function LegalContact() {
  if (!legalConfig.contactEmail) {
    return <span>the support contact provided during onboarding or in your service agreement</span>
  }
  return <a className="font-medium text-brand underline" href={`mailto:${legalConfig.contactEmail}`}>{legalConfig.contactEmail}</a>
}
