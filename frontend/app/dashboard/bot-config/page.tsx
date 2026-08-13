'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bot, CheckCircle2, KeyRound, Pause, Play, Save, Sparkles } from 'lucide-react'
import api from '@/lib/api'

type FormState = {
  name: string; industry: string; description: string; address: string; openingHours: string;
  bookingInstructions: string; emergencyContact: string; knowledgeBase: string;
  assistantName: string; welcomeMessage: string; language: string;
  whatsappPhoneNumber: string; whatsappPhoneNumberId: string;
  whatsappBusinessId: string; whatsappAccessToken: string; isBotPaused: boolean;
}

const initial: FormState = {
  name: '', industry: 'other', description: '', address: '', openingHours: '', bookingInstructions: '',
  emergencyContact: '', knowledgeBase: '', assistantName: 'Business Assistant',
  welcomeMessage: 'Thank you for contacting us. How can we help you today?', language: 'english',
  whatsappPhoneNumber: '', whatsappPhoneNumberId: '', whatsappBusinessId: '', whatsappAccessToken: '', isBotPaused: false,
}

export default function BotConfigPage() {
  const router = useRouter()
  const [businessId, setBusinessId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(initial)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      let id = new URLSearchParams(window.location.search).get('id')
      if (!id) {
        const list: any = await api.get('/businesses')
        id = list.data?.[0]?.id || null
      }
      if (!id) return
      setBusinessId(id)
      const response: any = await api.get(`/businesses/${id}`)
      const data = response.data
      setForm((current) => ({ ...current, ...Object.fromEntries(Object.keys(current).map((key) => [key, data[key] ?? current[key as keyof FormState]])), whatsappAccessToken: '' }))
    }
    load().catch(() => setError('We could not load the business settings.'))
  }, [])

  const set = (key: keyof FormState, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setSaved(false)
    try {
      const payload: Record<string, string | boolean> = { ...form }
      if (!payload.whatsappAccessToken) delete payload.whatsappAccessToken
      const response: any = businessId ? await api.patch(`/businesses/${businessId}`, payload) : await api.post('/businesses', payload)
      const id = response.data.id
      setBusinessId(id); setSaved(true)
      if (!businessId) router.replace(`/dashboard/bot-config?id=${id}`)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'The business settings could not be saved.')
    } finally { setSaving(false) }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-[#73807a]">Assistant configuration</p><h1 className="display-font mt-1 text-4xl sm:text-5xl">Teach it how your business works.</h1><p className="mt-3 max-w-2xl leading-7 text-[#6d7873]">Choose a business type, add approved facts, and define the customer details to capture.</p></div>
        {businessId && <button type="button" onClick={() => set('isBotPaused', !form.isBotPaused)} className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold ${form.isBotPaused ? 'bg-[#e7eee9] text-[#174b3a]' : 'bg-[#f8e7e1] text-[#9b4b38]'}`}>{form.isBotPaused ? <Play size={16} /> : <Pause size={16} />}{form.isBotPaused ? 'Resume after save' : 'Pause after save'}</button>}
      </div>

      <form onSubmit={submit} className="mt-8 space-y-5">
        {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">{error}</div>}
        {saved && <div className="flex items-center gap-2 rounded-2xl border border-[#cde1d5] bg-[#eaf5ee] px-5 py-4 text-sm text-[#276046]"><CheckCircle2 size={17} />Business settings saved.</div>}

        <Panel icon={<Sparkles />} eyebrow="Business profile" title="The facts customers ask for">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Business name" required value={form.name} onChange={(v) => set('name', v)} placeholder="Your business name" />
            <label className="text-sm font-medium text-[#44504b]">Business type<select value={form.industry} onChange={(e) => set('industry', e.target.value)} className="mt-2 w-full rounded-xl border border-[#d8ded9] bg-white px-4 py-3 outline-none focus:border-[#39705b]"><option value="other">Other / custom</option><option value="restaurant">Restaurant or cafe</option><option value="ecommerce">Ecommerce store</option><option value="shop">Retail shop</option><option value="salon">Salon or spa</option><option value="aesthetic_clinic">Aesthetic clinic</option><option value="medical_clinic">Medical clinic</option><option value="real_estate">Real estate</option><option value="automotive">Automotive</option><option value="tutor">Education or tutor</option><option value="professional_services">Professional services</option></select></label>
            <Field label="Assistant name" value={form.assistantName} onChange={(v) => set('assistantName', v)} placeholder="Business Assistant" />
            <Field label="Business address" value={form.address} onChange={(v) => set('address', v)} placeholder="Building, street, city" />
            <Field label="Contact for escalation" value={form.emergencyContact} onChange={(v) => set('emergencyContact', v)} placeholder="+92 300 0000000" />
          </div>
          <Area label="About the business" value={form.description} onChange={(v) => set('description', v)} placeholder="A short, factual description of what the business offers." />
          <Area label="Opening hours" value={form.openingHours} onChange={(v) => set('openingHours', v)} placeholder={'Monday–Saturday: 10am–7pm\nSunday: Closed'} />
          <Area label="Lead, order, or booking instructions" value={form.bookingInstructions} onChange={(v) => set('bookingInstructions', v)} placeholder="Ask for the name, product or service interest, preferred time, and any details staff need to follow up." />
        </Panel>

        <Panel icon={<Bot />} eyebrow="Knowledge & tone" title="Accurate, business-approved answers">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="text-sm font-medium text-[#44504b]">Conversation language<select value={form.language} onChange={(e) => set('language', e.target.value)} className="mt-2 w-full rounded-xl border border-[#d8ded9] bg-white px-4 py-3 outline-none focus:border-[#39705b]"><option value="english">English</option><option value="urdu">Urdu</option><option value="roman_urdu">Roman Urdu</option></select></label>
            <Field label="Welcome message" value={form.welcomeMessage} onChange={(v) => set('welcomeMessage', v)} placeholder="How can we help you?" />
          </div>
          <Area rows={10} label="Products, services, pricing and FAQs" value={form.knowledgeBase} onChange={(v) => set('knowledgeBase', v)} placeholder={'Add one approved fact per line. For example:\n\nDelivery is available across Karachi.\nStandard delivery takes 2–3 working days.\nReturns are accepted within 7 days when unused.\nStaff must confirm stock and final totals.'} />
        </Panel>

        <Panel icon={<KeyRound />} eyebrow="WhatsApp connection" title="Connect Meta Cloud API">
          <p className="-mt-2 mb-5 text-sm leading-6 text-[#74807b]">You can save the business before connecting WhatsApp. Credentials remain on the server and are never displayed again.</p>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Business WhatsApp number" value={form.whatsappPhoneNumber} onChange={(v) => set('whatsappPhoneNumber', v.replace(/\D/g, ''))} placeholder="923001234567" />
            <Field label="Phone number ID" value={form.whatsappPhoneNumberId} onChange={(v) => set('whatsappPhoneNumberId', v)} placeholder="From Meta WhatsApp setup" />
            <Field label="Business account ID" value={form.whatsappBusinessId} onChange={(v) => set('whatsappBusinessId', v)} placeholder="WhatsApp Business Account ID" />
            <Field type="password" label="Permanent access token" value={form.whatsappAccessToken} onChange={(v) => set('whatsappAccessToken', v)} placeholder={businessId ? 'Leave blank to keep existing token' : 'Meta access token'} />
          </div>
        </Panel>

        <div className="sticky bottom-4 flex items-center justify-end rounded-2xl border border-[#dfe3df] bg-white/90 p-3 shadow-lg backdrop-blur">
          <button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#174b3a] px-6 py-3 font-semibold text-white disabled:opacity-60"><Save size={17} />{saving ? 'Saving…' : businessId ? 'Save business settings' : 'Create business assistant'}</button>
        </div>
      </form>
    </div>
  )
}

function Panel({ icon, eyebrow, title, children }: { icon: React.ReactNode; eyebrow: string; title: string; children: React.ReactNode }) { return <section className="rounded-[1.7rem] bg-white p-6 shadow-sm sm:p-8"><div className="mb-7 flex items-center gap-4"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#e4efe8] text-[#174b3a]">{icon}</span><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#89938f]">{eyebrow}</p><h2 className="mt-1 text-xl font-semibold">{title}</h2></div></div><div className="space-y-5">{children}</div></section> }
function Field({ label, value, onChange, placeholder, required, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; required?: boolean; type?: string }) { return <label className="text-sm font-medium text-[#44504b]">{label}<input type={type} required={required} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-2 w-full rounded-xl border border-[#d8ded9] px-4 py-3 outline-none transition focus:border-[#39705b] focus:ring-2 focus:ring-[#e1eee7]" /></label> }
function Area({ label, value, onChange, placeholder, rows = 4 }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; rows?: number }) { return <label className="block text-sm font-medium text-[#44504b]">{label}<textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-2 w-full resize-y rounded-xl border border-[#d8ded9] px-4 py-3 leading-6 outline-none transition focus:border-[#39705b] focus:ring-2 focus:ring-[#e1eee7]" /></label> }
