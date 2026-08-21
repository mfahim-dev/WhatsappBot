'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  Bot,
  CalendarCheck,
  Compass,
  FlaskConical,
  MessageCircle,
  PauseCircle,
  Percent,
  Settings2,
  TrendingUp,
} from 'lucide-react'
import api from '@/lib/api'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { SparklineChart, SparklinePoint } from '@/components/analytics/SparklineChart'

interface AnalyticsData {
  messagesPerDay: SparklinePoint[]
  topIntents: Array<{ intent: string; count: number }>
  conversionRate: number
  totalMessages30d: number
  totalConversations: number
  totalLeads: number
}

export default function DashboardPage() {
  const { business, loading } = useBusinessSelection()
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null)
  const analyticsLoading = Boolean(business?.id && loadedBusinessId !== business.id)

  useEffect(() => {
    if (!business?.id) return

    let active = true
    const loadAnalytics = async () => {
      try {
        const res: any = await api.get(`/businesses/${business.id}/analytics`)
        if (active && res.data) {
          setAnalytics(res.data)
        }
      } catch (err) {
        console.error('Failed to load analytics:', err)
      } finally {
        if (active) setLoadedBusinessId(business.id)
      }
    }

    void loadAnalytics()
    return () => {
      active = false
    }
  }, [business?.id])

  if (loading) return <DashboardSkeleton />
  if (!business) return (
    <div className="mx-auto max-w-3xl pt-10">
      <div className="rounded-[2rem] bg-white p-8 text-center shadow-sm sm:p-12">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e0eee6] text-[#174b3a]"><Bot /></span>
        <h1 className="display-font mt-6 text-4xl">Create your business assistant</h1>
        <p className="mx-auto mt-3 max-w-lg leading-7 text-[#68736f]">Select your business type and add the facts your assistant may use. Connect WhatsApp after the profile is ready.</p>
        <Link href="/dashboard/bot-config" className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#174b3a] px-6 py-3 font-semibold text-white">Start business setup <ArrowRight size={17} /></Link>
      </div>
    </div>
  )

  const usage = Math.min(100, Math.round((business.messagesUsedThisMonth / business.monthlyMessageLimit) * 100))
  const convPercent = Math.round((analytics?.conversionRate ?? 0) * 100)
  const totalIntentVolume = analytics?.topIntents?.reduce((sum, item) => sum + item.count, 0) || 1

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium capitalize text-[#73807a]">{business.industry.replace(/_/g, ' ')} overview</p><h1 className="display-font mt-1 text-4xl sm:text-5xl">Good day, {business.name}</h1></div>
        <Link href={`/dashboard/bot-config?id=${business.id}`} className="inline-flex items-center justify-center gap-2 rounded-full border border-[#d1d8d3] bg-white px-5 py-3 text-sm font-semibold"><Settings2 size={17} />Edit assistant</Link>
      </div>

      {/* Primary KPI Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat href="/dashboard/conversations" icon={<MessageCircle />} label="Conversations" value={business._count.conversations} detail="All customer threads" />
        <Stat href="/dashboard/leads" icon={<CalendarCheck />} label="Customer leads" value={business._count.leads} detail="Order, booking, or sales intent" />
        <Stat icon={<PauseCircle />} label="Assistant status" value={business.isBotPaused ? 'Paused' : 'Active'} detail={business.whatsappPhoneNumber ? `+${business.whatsappPhoneNumber}` : 'WhatsApp not connected'} />
      </div>

      {/* Analytics & Sparkline Section */}
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        {/* 30-Day Activity Sparkline */}
        <section className="rounded-[1.7rem] border border-[#e0e4e0] bg-white p-7 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#73807a]">
                <Activity size={14} className="text-[#174b3a]" /> 30-Day Message Activity
              </p>
              <h2 className="display-font mt-1 text-2xl">Customer engagement</h2>
            </div>
            <span className="rounded-full bg-[#edf4f0] px-3 py-1 text-xs font-semibold text-[#174b3a]">
              {analytics?.totalMessages30d ?? 0} total
            </span>
          </div>

          <div className="mt-6">
            {analyticsLoading ? (
              <div className="h-32 w-full animate-pulse rounded-2xl bg-[#f2f4f2]" />
            ) : (
              <SparklineChart data={analytics?.messagesPerDay || []} height={140} />
            )}
          </div>
          <p className="mt-4 text-xs text-[#87928d]">
            Daily inbound customer queries and automated assistant responses over the last 30 days.
          </p>
        </section>

        {/* Conversion Rate & Top Intents */}
        <div className="flex flex-col gap-5">
          {/* Conversion Rate Card */}
          <section className="rounded-[1.7rem] border border-[#e0e4e0] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#73807a]">
                <Percent size={14} className="text-[#174b3a]" /> Lead Conversion Rate
              </span>
              <TrendingUp size={16} className="text-[#2b6a52]" />
            </div>
            <div className="mt-3 flex items-baseline gap-3">
              <p className="display-font text-4xl text-[#17201d]">{convPercent}%</p>
              <p className="text-xs text-[#73807a]">
                ({analytics?.totalLeads ?? business._count.leads} leads / {analytics?.totalConversations ?? business._count.conversations} threads)
              </p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#edf1ee]">
              <div
                className="h-full rounded-full bg-[#174b3a] transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(4, convPercent))}%` }}
              />
            </div>
          </section>

          {/* Top Intents Card */}
          <section className="flex-1 rounded-[1.7rem] border border-[#e0e4e0] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#73807a]">
                <Compass size={14} className="text-[#174b3a]" /> Top Customer Intents
              </span>
            </div>
            <div className="mt-4 space-y-2.5">
              {(analytics?.topIntents || [
                { intent: 'booking', count: 0 },
                { intent: 'pricing', count: 0 },
                { intent: 'hours', count: 0 },
              ]).slice(0, 3).map((item) => {
                const ratio = Math.round((item.count / totalIntentVolume) * 100)
                return (
                  <div key={item.intent} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold capitalize text-[#2b3531]">{item.intent}</span>
                      <span className="text-[#73807a]">{item.count} ({ratio}%)</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#edf1ee]">
                      <div
                        className="h-full rounded-full bg-[#417663]"
                        style={{ width: `${Math.max(4, ratio)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Pilot Checklist & Monthly Usage */}
      <div className="grid gap-5 lg:grid-cols-[1.4fr_.6fr]">
        <section className="rounded-[1.7rem] bg-[#174b3a] p-7 text-white sm:p-8">
          <div className="flex items-center justify-between"><div><p className="text-sm text-[#b9d0c6]">Pilot checklist</p><h2 className="mt-1 text-2xl font-semibold">Get ready for the first enquiry</h2></div><Bot className="text-[#9fc3b3]" /></div>
          <div className="mt-7 space-y-3">
            <Checklist done={business.setupCompletion === 100} title={`Business profile ${business.setupCompletion}% complete`} />
            <Checklist done={Boolean(business.whatsappPhoneNumber)} title="WhatsApp Cloud API connected" />
            <Checklist done={business._count.conversations > 0} title="First test conversation completed" />
          </div>
          <div className="mt-7 flex flex-wrap gap-5"><Link href="/dashboard/test-assistant" className="inline-flex items-center gap-2 text-sm font-semibold text-white"><FlaskConical size={16} />Test assistant</Link><Link href={`/dashboard/bot-config?id=${business.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-white">Continue setup <ArrowRight size={16} /></Link></div>
        </section>
        <section className="rounded-[1.7rem] border border-[#e0e4e0] bg-white p-7 shadow-sm">
          <p className="text-sm text-[#73807a]">Monthly usage</p><p className="mt-3 text-3xl font-semibold">{business.messagesUsedThisMonth}<span className="text-base font-normal text-[#89928e]"> / {business.monthlyMessageLimit}</span></p>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-[#e8ede9]"><div className="h-full rounded-full bg-[#e8866b]" style={{ width: `${usage}%` }} /></div>
          <p className="mt-4 text-sm leading-6 text-[#73807a]">AI replies used in the current billing cycle.</p>
          <Link href="/dashboard/billing" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#174b3a]">View plan <ArrowRight size={15} /></Link>
        </section>
      </div>
    </div>
  )
}

function Stat({ icon, label, value, detail, href }: { icon: React.ReactNode; label: string; value: string | number; detail: string; href?: string }) {
  const content = <><div className="flex items-center gap-2 text-sm text-[#73807a]"><span className="text-[#3d725e]">{icon}</span>{label}</div><p className="mt-5 text-3xl font-semibold">{value}</p><p className="mt-1 text-sm text-[#8a9490]">{detail}</p></>
  return href ? <Link href={href} className="rounded-[1.5rem] border border-[#e0e4e0] bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">{content}</Link> : <div className="rounded-[1.5rem] border border-[#e0e4e0] bg-white p-6 shadow-sm">{content}</div>
}
function Checklist({ done, title }: { done: boolean; title: string }) { return <div className="flex items-center gap-3 rounded-xl bg-white/[.07] px-4 py-3 text-sm"><span className={`grid h-5 w-5 place-items-center rounded-full ${done ? 'bg-[#b9dec9] text-[#174b3a]' : 'border border-white/30'}`}>{done ? '✓' : ''}</span>{title}</div> }
function DashboardSkeleton() { return <div className="mx-auto max-w-6xl animate-pulse"><div className="h-12 w-72 rounded-xl bg-[#e2e5e1]" /><div className="mt-8 grid gap-4 sm:grid-cols-3">{[1,2,3].map((x) => <div key={x} className="h-40 rounded-3xl bg-white" />)}</div></div> }
