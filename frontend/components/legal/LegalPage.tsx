import Link from 'next/link'
import type { ReactNode } from 'react'
import { legalConfig } from '@/lib/legal'

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[#e4e7e3] pt-8">
      <h2 className="text-xl font-semibold text-[#24332d]">{title}</h2>
      <div className="mt-3 space-y-3 leading-7 text-[#5d6964]">{children}</div>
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
    <main className="min-h-screen bg-[#f7f4ed]">
      <header className="border-b border-[#e1e4e1] bg-white/80 px-6 py-5 backdrop-blur lg:px-10">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <Link href="/" className="font-semibold text-[#174b3a]">✦ {legalConfig.operatorName}</Link>
          <nav className="flex gap-5 text-sm text-[#5d6964]">
            <Link href="/privacy" className="hover:text-[#174b3a]">Privacy</Link>
            <Link href="/terms" className="hover:text-[#174b3a]">Terms</Link>
          </nav>
        </div>
      </header>
      <article className="mx-auto max-w-4xl px-6 py-14 sm:py-20">
        <p className="text-sm font-semibold uppercase tracking-[.18em] text-[#b65e48]">Legal</p>
        <h1 className="display-font mt-4 text-4xl sm:text-6xl">{title}</h1>
        <p className="mt-5 max-w-3xl text-lg leading-8 text-[#66716d]">{summary}</p>
        <p className="mt-4 text-sm text-[#7b8581]">Effective: {legalConfig.effectiveDate}</p>
        <div className="mt-12 space-y-9">{children}</div>
      </article>
      <footer className="border-t border-[#e1e4e1] px-6 py-7 text-sm text-[#66716d] lg:px-10">
        <div className="mx-auto flex max-w-4xl flex-col justify-between gap-3 sm:flex-row">
          <span>© {new Date().getFullYear()} {legalConfig.operatorName}</span>
          <Link href="/" className="hover:text-[#174b3a]">Return home</Link>
        </div>
      </footer>
    </main>
  )
}

export function LegalContact() {
  if (!legalConfig.contactEmail) {
    return <span>the support contact provided during onboarding or in your service agreement</span>
  }
  return <a className="font-medium text-[#174b3a] underline" href={`mailto:${legalConfig.contactEmail}`}>{legalConfig.contactEmail}</a>
}
