import Link from 'next/link'
import { PublicHeader } from '@/components/layout/PublicHeader'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <PublicHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-16"><div className="card-shadow w-full max-w-md rounded-3xl border border-line bg-white p-7 sm:p-9">{children}</div></main>
      <footer className="border-t border-line px-6 py-5"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted sm:justify-between"><span>Secure access to WhatsApp Assistant</span><div className="flex gap-4"><Link href="/privacy" className="hover:text-brand">Privacy</Link><Link href="/terms" className="hover:text-brand">Terms</Link></div></div></footer>
    </div>
  )
}
