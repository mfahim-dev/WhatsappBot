import Link from 'next/link'
import { ArrowRight, Check, MessageCircle, Settings2, Sparkles, UsersRound } from 'lucide-react'

const industries = ['Restaurants', 'Online stores', 'Clinics', 'Salons', 'Real estate', 'Automotive', 'Education', 'Professional services']
const benefits = [
  ['Answer repetitive questions', 'Use your own products, services, prices, hours, policies, and FAQs—never a generic public answer.'],
  ['Capture business outcomes', 'Collect orders, booking requests, quotations, viewings, consultation requests, and qualified leads.'],
  ['Keep people in control', 'Pause automation or take over any conversation from one shared customer inbox.'],
]

export default function Home() {
  return (
    <main className="overflow-hidden">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 lg:px-10">
        <Link href="/" className="flex items-center gap-3 font-semibold tracking-tight"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#174b3a] text-white"><Sparkles size={18} /></span>WhatsApp Assistant</Link>
        <nav className="hidden items-center gap-6 text-sm text-[#52605b] md:flex lg:gap-8">
          <a href="#how-it-works" className="hover:text-[#174b3a]">How it works</a>
          <a href="#customize" className="hover:text-[#174b3a]">Customize</a>
          <Link href="/privacy" className="hover:text-[#174b3a]">Privacy</Link>
          <Link href="/terms" className="hover:text-[#174b3a]">Terms</Link>
          <Link href="/login" className="hover:text-[#174b3a]">Sign in</Link>
          <Link href="/signup" className="rounded-full bg-[#174b3a] px-5 py-2.5 font-medium text-white hover:bg-[#0f392b]">Start pilot</Link>
        </nav>
        <Link href="/signup" className="rounded-full bg-[#174b3a] px-4 py-2 text-sm font-medium text-white md:hidden">Start</Link>
      </header>

      <section className="relative mx-auto grid max-w-7xl gap-14 px-6 pb-24 pt-16 lg:grid-cols-[1.03fr_.97fr] lg:px-10 lg:pt-24">
        <div className="relative z-10 animate-rise">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#c9d8cf] bg-white px-4 py-2 text-sm text-[#315c4c]"><span className="h-2 w-2 rounded-full bg-[#e8866b]" />Custom AI customer service on WhatsApp</div>
          <h1 className="display-font max-w-3xl text-5xl leading-[.98] sm:text-6xl lg:text-7xl">Your business, ready to reply.</h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-[#65706c]">Build a WhatsApp assistant around your business—not the other way around. It learns your approved information, captures the outcomes you care about, and calls in your team when needed.</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#174b3a] px-7 py-4 font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#0f392b]">Build your assistant <ArrowRight size={18} /></Link>
            <a href="#how-it-works" className="inline-flex items-center justify-center rounded-full border border-[#cbd3ce] bg-white px-7 py-4 font-semibold text-[#314039]">See how it works</a>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#66716d]">{['English, Urdu & Roman Urdu', 'Human takeover', 'Your knowledge and rules'].map((item) => <span key={item} className="flex items-center gap-2"><Check size={15} className="text-[#26725a]" />{item}</span>)}</div>
        </div>

        <div className="relative min-h-[520px] animate-rise [animation-delay:120ms]">
          <div className="soft-grid absolute -inset-10 -z-10 rounded-[3rem] opacity-70" />
          <div className="surface-shadow ml-auto max-w-[500px] rounded-[2rem] border border-white/80 bg-white p-4 sm:p-6">
            <div className="flex items-center gap-3 border-b border-[#edf0ed] pb-5"><div className="grid h-12 w-12 place-items-center rounded-full bg-[#e3eee7] text-[#174b3a]"><Sparkles size={19} /></div><div><p className="font-semibold">Your Business Assistant</p><p className="text-sm text-[#71807a]">Typically replies instantly</p></div><span className="ml-auto rounded-full bg-[#eaf5ee] px-3 py-1 text-xs font-medium text-[#26725a]">Online</span></div>
            <div className="space-y-4 py-6 text-[15px] leading-6">
              <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-[#f0f2ef] px-4 py-3">Hi, is the walnut desk available for delivery to Lahore?</div>
              <div className="ml-auto max-w-[86%] rounded-2xl rounded-tr-sm bg-[#dcece3] px-4 py-3 text-[#163f31]">The walnut desk is listed at PKR 48,000. Lahore delivery is available; staff will confirm stock and the final delivery charge. Would you like me to request a quote?</div>
              <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-[#f0f2ef] px-4 py-3">Yes, please. I need two.</div>
              <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-[#dcece3] px-4 py-3 text-[#163f31]">Certainly. Please share your name and delivery area, and the sales team will confirm availability and the total.</div>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-[#dde3df] bg-[#fbfbf9] px-4 py-3 text-sm text-[#8a9490]"><MessageCircle size={17} />Type a message...</div>
          </div>
          <div className="absolute -bottom-3 left-0 rounded-2xl border border-[#e4e8e5] bg-white p-4 shadow-xl"><p className="text-xs uppercase tracking-[.16em] text-[#7b8581]">New sales lead</p><p className="mt-1 font-semibold">2 × walnut desk · Lahore</p></div>
        </div>
      </section>

      <section id="customize" className="border-y border-[#e1e5e2] bg-white px-6 py-8 lg:px-10"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm font-medium text-[#66716d]">{industries.map((industry) => <span key={industry}>{industry}</span>)}</div></section>

      <section id="how-it-works" className="bg-[#174b3a] px-6 py-24 text-white lg:px-10">
        <div className="mx-auto max-w-7xl"><p className="text-sm font-semibold uppercase tracking-[.2em] text-[#abd0be]">One platform, your workflow</p><div className="mt-4 grid gap-8 lg:grid-cols-2 lg:items-end"><h2 className="display-font text-4xl leading-tight sm:text-5xl">Configure the business. Keep control of the conversation.</h2><p className="max-w-xl text-lg leading-8 text-[#c9ddd3]">Choose an industry template, add your own information and instructions, then decide when the assistant should capture a lead or hand over to staff.</p></div>
          <div className="mt-14 grid gap-5 md:grid-cols-3">{benefits.map(([title, copy], index) => <article key={title} className="rounded-3xl border border-white/15 bg-white/[.06] p-7"><span className="text-sm text-[#94bbaa]">0{index + 1}</span><h3 className="mt-8 text-xl font-semibold">{title}</h3><p className="mt-3 leading-7 text-[#bdd2c8]">{copy}</p></article>)}</div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-12 px-6 py-24 lg:grid-cols-2 lg:px-10"><div><p className="text-sm font-semibold uppercase tracking-[.2em] text-[#b65e48]">Designed for trust</p><h2 className="display-font mt-4 text-4xl sm:text-5xl">Useful answers without made-up business facts.</h2></div><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-3xl bg-[#f0e9df] p-6"><Settings2 className="text-[#174b3a]" /><h3 className="mt-8 font-semibold">Industry templates</h3><p className="mt-2 text-sm leading-6 text-[#66716d]">Start with relevant behavior, then customize products, services, tone, policies, and lead questions.</p></div><div className="rounded-3xl bg-[#dfece5] p-6"><UsersRound className="text-[#174b3a]" /><h3 className="mt-8 font-semibold">Human when it matters</h3><p className="mt-2 text-sm leading-6 text-[#66716d]">Customers can request a person, and staff can pause or resume automation at any time.</p></div></div></section>
      <footer className="border-t border-[#e1e4e1] px-6 py-8 lg:px-10"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 text-sm text-[#66716d] sm:flex-row"><span>WhatsApp Assistant · Pilot MVP</span><div className="flex flex-wrap gap-5"><span>Customizable for service, retail, booking, and sales businesses</span><Link href="/privacy" className="hover:text-[#174b3a]">Privacy</Link><Link href="/terms" className="hover:text-[#174b3a]">Terms</Link></div></div></footer>
    </main>
  )
}
