import Link from 'next/link'
import { ArrowRight, Check, MessageCircle, Settings2, Sparkles, UsersRound } from 'lucide-react'
import { PublicFooter } from '@/components/layout/PublicFooter'
import { PublicHeader } from '@/components/layout/PublicHeader'

const industries = ['Restaurants', 'Online stores', 'Clinics', 'Salons', 'Real estate', 'Automotive', 'Education', 'Professional services']
const benefits = [
  ['Answer repetitive questions', 'Use your own products, services, prices, hours, policies, and FAQs—never a generic public answer.'],
  ['Capture business outcomes', 'Collect orders, booking requests, quotations, viewings, consultation requests, and qualified leads.'],
  ['Keep people in control', 'Pause automation or take over any conversation from one shared customer inbox.'],
]

export default function Home() {
  return (
    <div className="overflow-hidden bg-canvas">
      <PublicHeader />
      <main>

      <section className="relative mx-auto grid max-w-7xl gap-14 px-6 pb-20 pt-14 sm:pt-16 lg:grid-cols-[1.03fr_.97fr] lg:px-10 lg:pb-24 lg:pt-24">
        <div className="relative z-10 animate-rise">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#c9d8cf] bg-white px-4 py-2 text-sm text-[#315c4c]"><span className="h-2 w-2 rounded-full bg-accent" />Custom AI customer service on WhatsApp</div>
          <h1 className="page-title max-w-3xl text-5xl sm:text-6xl lg:text-7xl">Your business, ready to reply.</h1>
          <p className="page-copy mt-7 max-w-xl text-lg">Build a WhatsApp assistant around your business—not the other way around. It learns your approved information, captures the outcomes you care about, and calls in your team when needed.</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="ui-button-primary px-7 py-4 text-base">Build your assistant <ArrowRight size={18} /></Link>
            <a href="#how-it-works" className="ui-button-secondary px-7 py-4 text-base">See how it works</a>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">{['English, Urdu & Roman Urdu', 'Human takeover', 'Your knowledge and rules'].map((item) => <span key={item} className="flex items-center gap-2"><Check size={15} className="text-brand-mid" />{item}</span>)}</div>
        </div>

        <div className="relative min-h-[500px] animate-rise sm:min-h-[520px] [animation-delay:120ms]">
          <div className="soft-grid absolute -inset-10 -z-10 rounded-[3rem] opacity-70" />
          <div className="surface-shadow ml-auto max-w-[500px] rounded-[2rem] border border-white/80 bg-white p-4 sm:p-6">
            <div className="flex items-center gap-3 border-b border-line pb-5"><div className="grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand"><Sparkles size={19} /></div><div><p className="font-semibold">Your Business Assistant</p><p className="text-sm text-[#71807a]">Typically replies instantly</p></div><span className="ml-auto rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand-mid">Online</span></div>
            <div className="space-y-4 py-6 text-[15px] leading-6">
              <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-surface-subtle px-4 py-3">Hi, is the walnut desk available for delivery to Lahore?</div>
              <div className="ml-auto max-w-[86%] rounded-2xl rounded-tr-sm bg-brand-soft px-4 py-3 text-brand-dark">The walnut desk is listed at PKR 48,000. Lahore delivery is available; staff will confirm stock and the final delivery charge. Would you like me to request a quote?</div>
              <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-surface-subtle px-4 py-3">Yes, please. I need two.</div>
              <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-brand-soft px-4 py-3 text-brand-dark">Certainly. Please share your name and delivery area, and the sales team will confirm availability and the total.</div>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-[#dde3df] bg-[#fbfbf9] px-4 py-3 text-sm text-subtle"><MessageCircle size={17} />Type a message...</div>
          </div>
          <div className="absolute -bottom-3 left-0 max-w-[calc(100%-1rem)] rounded-2xl border border-line bg-white p-4 shadow-xl"><p className="text-xs uppercase tracking-[.16em] text-muted">New sales lead</p><p className="mt-1 font-semibold">2 × walnut desk · Lahore</p></div>
        </div>
      </section>

      <section id="customize" className="border-y border-line bg-white px-6 py-8 lg:px-10"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm font-medium text-muted">{industries.map((industry) => <span key={industry}>{industry}</span>)}</div></section>

      <section id="how-it-works" className="bg-brand-deep px-6 py-20 text-white sm:py-24 lg:px-10">
        <div className="mx-auto max-w-7xl"><p className="text-sm font-semibold uppercase tracking-[.2em] text-[#abd0be]">One platform, your workflow</p><div className="mt-4 grid gap-8 lg:grid-cols-2 lg:items-end"><h2 className="display-font text-4xl leading-tight sm:text-5xl">Configure the business. Keep control of the conversation.</h2><p className="max-w-xl text-lg leading-8 text-[#c9ddd3]">Choose an industry template, add your own information and instructions, then decide when the assistant should capture a lead or hand over to staff.</p></div>
          <div className="mt-14 grid gap-5 md:grid-cols-3">{benefits.map(([title, copy], index) => <article key={title} className="rounded-3xl border border-white/15 bg-white/[.06] p-7"><span className="text-sm text-[#94bbaa]">0{index + 1}</span><h3 className="mt-8 text-xl font-semibold">{title}</h3><p className="mt-3 leading-7 text-[#bdd2c8]">{copy}</p></article>)}</div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-12 px-6 py-24 lg:grid-cols-2 lg:px-10"><div><p className="text-sm font-semibold uppercase tracking-[.2em] text-accent">Designed for trust</p><h2 className="display-font mt-4 text-4xl sm:text-5xl">Useful answers without made-up business facts.</h2></div><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-3xl bg-accent-soft p-6"><Settings2 className="text-brand" /><h3 className="mt-8 font-semibold">Industry templates</h3><p className="mt-2 text-sm leading-6 text-muted">Start with relevant behavior, then customize products, services, tone, policies, and lead questions.</p></div><div className="rounded-3xl bg-brand-soft p-6"><UsersRound className="text-brand" /><h3 className="mt-8 font-semibold">Human when it matters</h3><p className="mt-2 text-sm leading-6 text-muted">Customers can request a person, and staff can pause or resume automation at any time.</p></div></div></section>
      </main>
      <PublicFooter />
    </div>
  )
}
