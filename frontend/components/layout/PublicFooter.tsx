import Link from 'next/link'
import { ArrowUpRight, Sparkles } from 'lucide-react'

export function PublicFooter() {
  return <footer className="border-t border-line bg-brand-deep text-white">
    <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:px-10">
      <div><Link href="/" className="flex items-center gap-3 font-extrabold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-brand-soft"><Sparkles size={18} /></span>WhatsApp Assistant</Link><p className="mt-4 max-w-sm text-sm leading-7 text-white/60">A configurable AI customer assistant for WhatsApp—built around approved business knowledge, measurable outcomes, and human control.</p></div>
      <FooterGroup title="Product" links={[["/#how-it-works", "How it works"], ["/#customize", "Solutions"], ["/signup", "Start pilot"]]} />
      <FooterGroup title="Account" links={[["/login", "Sign in"], ["/dashboard", "Dashboard"], ["/admin/login", "Owner console"]]} />
      <FooterGroup title="Legal" links={[["/privacy", "Privacy policy"], ["/terms", "Terms of service"]]} />
    </div>
    <div className="border-t border-white/10"><div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-5 text-xs text-white/45 sm:flex-row sm:items-center sm:justify-between lg:px-10"><span>© 2026 WhatsApp Assistant. All rights reserved.</span><span>Built for service, retail, booking, and sales teams.</span></div></div>
  </footer>
}

function FooterGroup({ title, links }: { title: string; links: Array<[string, string]> }) {
  return <div><p className="text-xs font-bold uppercase tracking-[.14em] text-brand-soft/70">{title}</p><div className="mt-4 space-y-3">{links.map(([href, label]) => <Link key={href} href={href} className="flex w-fit items-center gap-1 text-sm text-white/65 transition hover:text-white">{label}{href === '/signup' && <ArrowUpRight size={13} />}</Link>)}</div></div>
}
