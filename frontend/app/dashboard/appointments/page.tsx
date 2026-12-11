'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  Sparkles,
  UserRound,
  X,
  XCircle,
} from 'lucide-react'
import api from '@/lib/api'
import type {
  Appointment,
  AppointmentConfig,
  AppointmentSlot,
  AppointmentStats,
  AppointmentStatus,
  ScheduledReminder,
  WeekdayKey,
  WorkflowMode,
} from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { useInboxEvents } from '@/hooks/useInboxEvents'
import Select from '@/components/ui/Select'

type Tab = 'appointments' | 'reminders' | 'settings'

const STATUS_TABS: Array<['all' | AppointmentStatus, string]> = [
  ['all', 'All'],
  ['pending', 'Pending'],
  ['confirmed', 'Confirmed'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
  ['no_show', 'No-show'],
]

const WEEKDAYS: Array<[WeekdayKey, string]> = [
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['fri', 'Friday'],
  ['sat', 'Saturday'],
  ['sun', 'Sunday'],
]

const TIMEZONES = [
  { value: 'Asia/Karachi', label: 'Pakistan (Asia/Karachi, PKT)' },
  { value: 'Asia/Dubai', label: 'UAE (Asia/Dubai, GST)' },
  { value: 'Asia/Riyadh', label: 'Saudi Arabia (Asia/Riyadh, AST)' },
  { value: 'Europe/London', label: 'UK (Europe/London)' },
  { value: 'America/New_York', label: 'US Eastern (America/New_York)' },
  { value: 'UTC', label: 'UTC' },
]

const EMPTY_STATS: AppointmentStats = {
  total: 0,
  upcoming: 0,
  pending: 0,
  confirmed: 0,
  completed: 0,
  cancelled: 0,
  noShow: 0,
  remindersScheduled: 0,
  remindersSent: 0,
}

const DEFAULT_CONFIG: AppointmentConfig = {
  enabled: true,
  slotDurationMinutes: 30,
  bufferMinutes: 15,
  maxAdvanceDays: 14,
  workingHours: {
    mon: { enabled: true, start: '10:00', end: '19:00' },
    tue: { enabled: true, start: '10:00', end: '19:00' },
    wed: { enabled: true, start: '10:00', end: '19:00' },
    thu: { enabled: true, start: '10:00', end: '19:00' },
    fri: { enabled: true, start: '10:00', end: '19:00' },
    sat: { enabled: true, start: '11:00', end: '17:00' },
    sun: { enabled: false, start: '11:00', end: '17:00' },
  },
  reminder24hEnabled: true,
  reminder2hEnabled: true,
  followUpEnabled: true,
  followUpDelayHours: 24,
  leadFollowUp24hEnabled: true,
  reminderTemplateName: '',
  followUpTemplateName: '',
  confirmationMessage: '',
}

export default function AppointmentsPage() {
  const { businessId, business, loading: businessLoading, reloadBusinesses } = useBusinessSelection()
  const [tab, setTab] = useState<Tab>('appointments')
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [stats, setStats] = useState<AppointmentStats>(EMPTY_STATS)
  const [reminders, setReminders] = useState<ScheduledReminder[]>([])
  const [slots, setSlots] = useState<AppointmentSlot[]>([])
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>('appointments')
  const [timezone, setTimezone] = useState('Asia/Karachi')
  const [config, setConfig] = useState<AppointmentConfig>(DEFAULT_CONFIG)

  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)

  // Booking / reschedule modal state
  const [bookingOpen, setBookingOpen] = useState(false)
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [serviceName, setServiceName] = useState('')
  const [prefillLeadId, setPrefillLeadId] = useState<string | undefined>(undefined)
  const [prefillConversationId, setPrefillConversationId] = useState<string | undefined>(undefined)
  const [selectedSlot, setSelectedSlot] = useState('')
  const [notes, setNotes] = useState('')
  const [sendConfirmationNow, setSendConfirmationNow] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [prefillHandled, setPrefillHandled] = useState(false)

  const loadAll = useCallback(async (id: string) => {
    const [apptRes, remRes, settingsRes, slotsRes]: any[] = await Promise.all([
      api.get(`/appointments/business/${id}`, {
        params: { status: statusFilter, search: search.trim() || undefined },
      }),
      api.get(`/appointments/business/${id}/reminders`),
      api.get(`/appointments/business/${id}/settings`),
      api.get(`/appointments/business/${id}/slots`, { params: { days: 7 } }),
    ])

    setAppointments(apptRes.data?.appointments || [])
    setStats(apptRes.data?.stats || EMPTY_STATS)
    setReminders(remRes.data || [])
    if (settingsRes.data) {
      setWorkflowMode((settingsRes.data.workflowMode as WorkflowMode) || 'general')
      setTimezone(settingsRes.data.timezone || 'Asia/Karachi')
      setConfig({ ...DEFAULT_CONFIG, ...(settingsRes.data.appointmentConfig || {}) })
    }
    setSlots(slotsRes.data || [])
  }, [search, statusFilter])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      if (!businessId) {
        if (active && !businessLoading) setLoading(false)
        return
      }
      if (active) setError('')
      try {
        await loadAll(businessId)
      } catch {
        if (active) setError('Could not load appointments and automation settings.')
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => { active = false }
  }, [businessId, businessLoading, loadAll])

  // Auto-open booking modal when navigated via 1-click "Book slot" from Inbox or Leads
  useEffect(() => {
    if (loading || prefillHandled || typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('book') !== '1') return
    void Promise.resolve().then(() => {
      setPrefillHandled(true)
      setRescheduleTarget(null)
      setCustomerName(params.get('name') || '')
      setCustomerPhone(params.get('phone') || '')
      setServiceName(params.get('service') || '')
      setPrefillLeadId(params.get('leadId') || undefined)
      setPrefillConversationId(params.get('conversationId') || undefined)
      setSelectedSlot(slots[0]?.start || '')
      setBookingOpen(true)
    })
  }, [loading, prefillHandled, slots])

  useInboxEvents(businessId, {
    onAppointment: () => { if (businessId) void loadAll(businessId) },
    onReminder: () => { if (businessId) void loadAll(businessId) },
  })

  const groupedSlots = useMemo(() => {
    const groups: Record<string, AppointmentSlot[]> = {}
    for (const slot of slots) {
      if (!groups[slot.date]) groups[slot.date] = []
      groups[slot.date].push(slot)
    }
    return Object.entries(groups)
  }, [slots])

  const openNewBooking = () => {
    setRescheduleTarget(null)
    setCustomerName('')
    setCustomerPhone('')
    setServiceName('')
    setPrefillLeadId(undefined)
    setPrefillConversationId(undefined)
    setNotes('')
    setSelectedSlot(slots[0]?.start || '')
    setSendConfirmationNow(true)
    setBookingOpen(true)
  }

  const openReschedule = (appt: Appointment) => {
    setRescheduleTarget(appt)
    setCustomerName(appt.customerName)
    setCustomerPhone(appt.customerPhone)
    setServiceName(appt.serviceName || '')
    setNotes(appt.notes || '')
    setSelectedSlot(slots[0]?.start || '')
    setSendConfirmationNow(true)
    setBookingOpen(true)
  }

  const handleBookingSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!businessId || !selectedSlot || submitting) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      if (rescheduleTarget) {
        await api.patch(`/appointments/business/${businessId}/${rescheduleTarget.id}/reschedule`, {
          slotStart: selectedSlot,
          notes,
          sendConfirmationNow,
        })
        setNotice('Appointment rescheduled and automated WhatsApp reminders updated.')
      } else {
        await api.post(`/appointments/business/${businessId}`, {
          customerName,
          customerPhone,
          serviceName,
          slotStart: selectedSlot,
          notes,
          leadId: prefillLeadId,
          conversationId: prefillConversationId,
          source: 'dashboard',
          sendConfirmationNow,
        })
        setNotice('Appointment booked and automated WhatsApp reminders scheduled.')
      }
      setBookingOpen(false)
      await loadAll(businessId)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not save appointment.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleStatusChange = async (apptId: string, status: AppointmentStatus) => {
    if (!businessId) return
    setError('')
    setNotice('')
    try {
      await api.patch(`/appointments/business/${businessId}/${apptId}/status`, { status })
      setNotice(`Appointment marked as ${status.replace('_', ' ')}.`)
      await loadAll(businessId)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not update appointment status.')
    }
  }

  const handleReminderAction = async (reminderId: string, action: 'send-now' | 'cancel') => {
    if (!businessId) return
    setError('')
    setNotice('')
    try {
      await api.post(`/appointments/business/${businessId}/reminders/${reminderId}/${action}`)
      setNotice(action === 'send-now' ? 'Reminder queued for immediate delivery.' : 'Scheduled reminder cancelled.')
      await loadAll(businessId)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not update reminder.')
    }
  }

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault()
    if (!businessId || savingSettings) return
    setSavingSettings(true)
    setError('')
    setNotice('')
    try {
      await api.patch(`/appointments/business/${businessId}/settings`, {
        workflowMode,
        timezone,
        appointmentConfig: config,
      })
      setNotice('Slot schedule and WhatsApp reminder settings saved.')
      await Promise.all([loadAll(businessId), reloadBusinesses()])
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not save settings.')
    } finally {
      setSavingSettings(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl">
        <p className="page-eyebrow">Automated booking workflow</p>
        <h1 className="page-title mt-2 text-4xl sm:text-5xl">Appointments & reminders</h1>
        <div className="mt-7 grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-28 rounded-2xl bg-white card-shadow" />)}
        </div>
        <div className="mt-6 h-[420px] animate-pulse rounded-3xl bg-white card-shadow" />
      </div>
    )
  }

  if (!businessId || !business) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 text-center card-shadow">
        <CalendarClock className="mx-auto text-brand" />
        <h1 className="page-title mt-5 text-4xl">Create your business first</h1>
        <p className="mt-3 text-muted">Configure your business profile before enabling appointment slots and automated WhatsApp reminders.</p>
        <Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-white">Open Business Setup</Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="page-eyebrow">Phase 1 automation workflow</p>
          <h1 className="page-title mt-2 text-4xl sm:text-5xl">Appointments & reminders</h1>
          <p className="page-copy mt-3 max-w-2xl text-sm">
            Offer live booking slots on WhatsApp, confirm or cancel automatically from customer replies, and send 24h/2h reminders and post-visit follow-ups via BullMQ.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('settings')} className="ui-button-secondary">
            <Settings2 size={16} />Slot settings
          </button>
          <button type="button" onClick={openNewBooking} className="ui-button-primary">
            <Plus size={16} />Book appointment
          </button>
        </div>
      </div>

      {workflowMode !== 'appointments' && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e5d7be] bg-[#faf4e8] px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 shrink-0 text-[#9a6b30]" size={18} />
            <div>
              <p className="text-sm font-semibold text-ink">Appointment slots mode is currently off for {business.name}</p>
              <p className="mt-0.5 text-xs text-muted">Enable Appointments mode so your WhatsApp assistant shares open slots and handles CONFIRM / CANCEL replies automatically.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              setWorkflowMode('appointments')
              await api.patch(`/appointments/business/${businessId}/settings`, { workflowMode: 'appointments' })
              setNotice('Appointments workflow enabled for WhatsApp assistant.')
              await Promise.all([loadAll(businessId), reloadBusinesses()])
            }}
            className="shrink-0 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white"
          >
            Enable now
          </button>
        </div>
      )}

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="flex items-center gap-2 rounded-2xl border border-[#cde1d5] bg-brand-soft px-5 py-3 text-sm text-[#276046]"><CheckCircle2 size={16} />{notice}</div>}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={<CalendarClock size={18} />} label="Upcoming slots" value={stats.upcoming} detail={`${slots.length} open in next 7 days`} />
        <KpiCard icon={<Clock size={18} />} label="Pending confirmation" value={stats.pending} detail="Awaiting CONFIRM reply" />
        <KpiCard icon={<CheckCircle2 size={18} />} label="Confirmed visits" value={stats.confirmed} detail={`${stats.completed} completed`} />
        <KpiCard icon={<Bell size={18} />} label="WhatsApp reminders" value={stats.remindersScheduled} detail={`${stats.remindersSent} sent automatically`} />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        {([
          ['appointments', 'Appointments', CalendarClock],
          ['reminders', `Automated reminders (${reminders.length})`, Bell],
          ['settings', 'Slot & workflow settings', Settings2],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === key ? 'bg-brand text-white card-shadow' : 'bg-white text-muted hover:bg-surface-subtle'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Appointments List */}
      {tab === 'appointments' && (
        <section className="rounded-3xl border border-line bg-white p-5 card-shadow sm:p-7">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex flex-wrap gap-1.5">
              {STATUS_TABS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    statusFilter === key ? 'bg-brand text-white' : 'bg-surface-subtle text-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-72">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search customer, phone, service…"
                className="ui-field py-2 pl-10 text-sm"
              />
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {appointments.length === 0 ? (
              <div className="rounded-2xl bg-surface-subtle px-6 py-12 text-center">
                <CalendarClock className="mx-auto text-brand-mid" size={28} />
                <h3 className="mt-3 font-semibold text-ink">No appointments yet</h3>
                <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted">
                  Book your first slot here to test automated 24h/2h WhatsApp reminders and post-visit follow-ups, or let customers inquire directly on WhatsApp.
                </p>
                <button type="button" onClick={openNewBooking} className="ui-button-primary mt-5">
                  <Plus size={15} />Book first appointment
                </button>
              </div>
            ) : (
              appointments.map((appt) => (
                <div
                  key={appt.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-line p-4 transition hover:border-[#bfd0c6] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{appt.customerName}</span>
                      <StatusBadge status={appt.status} />
                      <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted">
                        +{appt.customerPhone}
                      </span>
                      {appt.serviceName && (
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand">
                          {appt.serviceName}
                        </span>
                      )}
                    </div>
                    <p className="flex flex-wrap items-center gap-3 text-xs text-muted">
                      <span className="inline-flex items-center gap-1 font-medium text-ink">
                        <Clock size={13} className="text-brand" />
                        {new Date(appt.slotStart).toLocaleString('en-PK', {
                          timeZone: timezone,
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                      <span>Source: {appt.source}</span>
                      {appt.reminders && appt.reminders.length > 0 && (
                        <span>
                          Reminders: {appt.reminders.filter((r) => r.status === 'sent').length} sent ·{' '}
                          {appt.reminders.filter((r) => r.status === 'scheduled').length} queued
                        </span>
                      )}
                    </p>
                    {appt.notes && <p className="text-xs text-subtle">{appt.notes}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {appt.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(appt.id, 'confirmed')}
                        className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand hover:bg-[#d4e7dc]"
                      >
                        <Check size={13} />Confirm
                      </button>
                    )}
                    {(appt.status === 'pending' || appt.status === 'confirmed') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(appt.id, 'completed')}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => openReschedule(appt)}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
                        >
                          <RefreshCw size={12} />Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(appt.id, 'cancelled')}
                          className="inline-flex items-center gap-1 rounded-full bg-[#faece7] px-3 py-1.5 text-xs font-semibold text-[#a64e3b]"
                        >
                          <XCircle size={13} />Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Tab 2: Automated Reminders Log */}
      {tab === 'reminders' && (
        <section className="rounded-3xl border border-line bg-white p-5 card-shadow sm:p-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-ink">BullMQ reminder & follow-up queue</h2>
              <p className="mt-1 text-xs text-muted">
                Every 24-hour reminder, 2-hour reminder, and post-visit follow-up is scheduled automatically when an appointment is created or rescheduled.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {reminders.length === 0 ? (
              <p className="rounded-2xl bg-surface-subtle px-6 py-10 text-center text-sm text-muted">
                No reminders scheduled yet. Book an appointment to see its automated reminders queued here.
              </p>
            ) : (
              reminders.map((rem) => (
                <div key={rem.id} className="rounded-2xl border border-line p-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand">
                          {rem.type.replace('_', ' ')}
                        </span>
                        <ReminderStatusBadge status={rem.status} />
                        <span className="text-xs font-medium text-ink">+{rem.customerPhone}</span>
                        <span className="text-xs text-subtle">
                          {rem.channel === 'whatsapp_template' && rem.templateName
                            ? `Template: ${rem.templateName}`
                            : 'WhatsApp text'}
                        </span>
                      </div>
                      <p className="text-sm text-ink">{rem.messageContent}</p>
                      <p className="text-xs text-muted">
                        Scheduled for:{' '}
                        {new Date(rem.scheduledFor).toLocaleString('en-PK', {
                          timeZone: timezone,
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                        {rem.sentAt ? ` · Sent ${new Date(rem.sentAt).toLocaleTimeString('en-PK', { timeZone: timezone })}` : ''}
                        {rem.error ? ` · ${rem.error}` : ''}
                      </p>
                    </div>

                    {(rem.status === 'scheduled' || rem.status === 'failed') && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleReminderAction(rem.id, 'send-now')}
                          className="inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <Send size={12} />Send now
                        </button>
                        {rem.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => void handleReminderAction(rem.id, 'cancel')}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Slot & Workflow Settings */}
      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 rounded-3xl border border-line bg-white p-6 card-shadow sm:p-8">
          <div>
            <h2 className="text-xl font-semibold text-ink">Workflow mode</h2>
            <p className="mt-1 text-xs text-muted">Choose which automation workflow powers this business on WhatsApp.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <ModeCard
                active={workflowMode === 'appointments'}
                title="Appointments & reminders"
                badge="Phase 1 Active"
                description="Share live open slots, confirm/cancel via WhatsApp replies, and send 24h/2h reminders & follow-ups."
                onClick={() => setWorkflowMode('appointments')}
              />
              <ModeCard
                active={workflowMode === 'general'}
                title="General Q&A + leads"
                badge="Base"
                description="Answer approved FAQs, services, pricing, hours, and capture leads for staff follow-up."
                onClick={() => setWorkflowMode('general')}
              />
              <ModeCard
                active={workflowMode === 'cod_confirmation'}
                title="COD order confirmation"
                badge="Phase 2 Active"
                description="Shopify & WooCommerce cash-on-delivery confirmation workflow. Manage stores in COD Orders."
                onClick={() => setWorkflowMode('cod_confirmation')}
              />
            </div>
          </div>

          <div className="grid gap-5 border-t border-line pt-6 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Select label="Business timezone" value={timezone} onChange={setTimezone} options={TIMEZONES} />
            </div>
            <label className="block text-sm font-medium text-ink">
              Slot duration (min)
              <input
                type="number"
                min={10}
                max={240}
                value={config.slotDurationMinutes}
                onChange={(e) => setConfig({ ...config, slotDurationMinutes: Number(e.target.value) || 30 })}
                className="ui-field mt-2"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Buffer between slots (min)
              <input
                type="number"
                min={0}
                max={120}
                value={config.bufferMinutes}
                onChange={(e) => setConfig({ ...config, bufferMinutes: Number(e.target.value) || 0 })}
                className="ui-field mt-2"
              />
            </label>
          </div>

          <div className="border-t border-line pt-6">
            <h3 className="font-semibold text-ink">Weekly slot hours</h3>
            <p className="mt-1 text-xs text-muted">Available slots are generated automatically from these hours minus existing bookings.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {WEEKDAYS.map(([dayKey, dayLabel]) => {
                const day = config.workingHours[dayKey]
                return (
                  <div key={dayKey} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3">
                    <label className="flex items-center gap-2.5 text-sm font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={day.enabled}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            workingHours: {
                              ...config.workingHours,
                              [dayKey]: { ...day, enabled: e.target.checked },
                            },
                          })
                        }
                        className="h-4 w-4 accent-brand"
                      />
                      {dayLabel}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        disabled={!day.enabled}
                        value={day.start}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            workingHours: {
                              ...config.workingHours,
                              [dayKey]: { ...day, start: e.target.value },
                            },
                          })
                        }
                        className="rounded-lg border border-line px-2.5 py-1.5 text-xs disabled:opacity-40"
                      />
                      <span className="text-xs text-muted">to</span>
                      <input
                        type="time"
                        disabled={!day.enabled}
                        value={day.end}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            workingHours: {
                              ...config.workingHours,
                              [dayKey]: { ...day, end: e.target.value },
                            },
                          })
                        }
                        className="rounded-lg border border-line px-2.5 py-1.5 text-xs disabled:opacity-40"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="space-y-4 border-t border-line pt-6">
            <h3 className="font-semibold text-ink">Automated WhatsApp reminders & follow-ups</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex items-start gap-3 rounded-2xl border border-line p-4 text-sm">
                <input
                  type="checkbox"
                  checked={config.reminder24hEnabled}
                  onChange={(e) => setConfig({ ...config, reminder24hEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-brand"
                />
                <span>
                  <strong className="block text-ink">24-hour reminder</strong>
                  <span className="text-xs text-muted">Reduces clinic no-shows with CONFIRM / CANCEL prompt</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl border border-line p-4 text-sm">
                <input
                  type="checkbox"
                  checked={config.reminder2hEnabled}
                  onChange={(e) => setConfig({ ...config, reminder2hEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-brand"
                />
                <span>
                  <strong className="block text-ink">2-hour reminder</strong>
                  <span className="text-xs text-muted">Short day-of nudge before the appointment</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl border border-line p-4 text-sm">
                <input
                  type="checkbox"
                  checked={config.followUpEnabled}
                  onChange={(e) => setConfig({ ...config, followUpEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-brand"
                />
                <span>
                  <strong className="block text-ink">Post-visit follow-up</strong>
                  <span className="text-xs text-muted">Sends thank-you & re-booking message after visit</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl border border-line p-4 text-sm">
                <input
                  type="checkbox"
                  checked={config.leadFollowUp24hEnabled !== false}
                  onChange={(e) => setConfig({ ...config, leadFollowUp24hEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-brand"
                />
                <span>
                  <strong className="block text-ink">24h silent-lead nudge</strong>
                  <span className="text-xs text-muted">Follows up once if a lead asked to book but did not reserve a slot</span>
                </span>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-sm font-medium text-ink">
                Follow-up delay (hours)
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={config.followUpDelayHours}
                  onChange={(e) => setConfig({ ...config, followUpDelayHours: Number(e.target.value) || 24 })}
                  className="ui-field mt-2"
                />
              </label>
              <label className="block text-sm font-medium text-ink">
                Meta reminder template (optional)
                <input
                  value={config.reminderTemplateName}
                  onChange={(e) => setConfig({ ...config, reminderTemplateName: e.target.value })}
                  placeholder="appointment_reminder_v1"
                  className="ui-field mt-2"
                />
              </label>
              <label className="block text-sm font-medium text-ink">
                Meta follow-up template (optional)
                <input
                  value={config.followUpTemplateName}
                  onChange={(e) => setConfig({ ...config, followUpTemplateName: e.target.value })}
                  placeholder="post_visit_followup_v1"
                  className="ui-field mt-2"
                />
              </label>
            </div>
            <p className="text-xs text-muted">
              Tip: Meta WhatsApp Cloud API requires an approved Utility template when sending automated reminders more than 24 hours after the customer’s last message. Leave blank during simulator testing.
            </p>
          </div>

          <div className="flex justify-end border-t border-line pt-4">
            <button type="submit" disabled={savingSettings} className="ui-button-primary">
              <Save size={16} />{savingSettings ? 'Saving…' : 'Save workflow settings'}
            </button>
          </div>
        </form>
      )}

      {/* Booking / Reschedule Modal */}
      {bookingOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 surface-shadow sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="page-eyebrow">{rescheduleTarget ? 'Update slot' : 'New booking'}</p>
                <h2 className="mt-1 text-2xl font-semibold text-ink">
                  {rescheduleTarget ? `Reschedule ${rescheduleTarget.customerName}` : 'Book an appointment slot'}
                </h2>
              </div>
              <button type="button" onClick={() => setBookingOpen(false)} className="ui-icon-button" aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleBookingSubmit} className="mt-6 space-y-4">
              {!rescheduleTarget && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-ink">
                      Customer name
                      <input
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Ayesha Khan"
                        className="ui-field mt-1.5"
                      />
                    </label>
                    <label className="block text-sm font-medium text-ink">
                      WhatsApp number
                      <input
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="923001234567"
                        className="ui-field mt-1.5"
                      />
                    </label>
                  </div>
                  <label className="block text-sm font-medium text-ink">
                    Service / treatment (optional)
                    <input
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      placeholder="HydraFacial Consultation"
                      className="ui-field mt-1.5"
                    />
                  </label>
                </>
              )}

              <div>
                <p className="text-sm font-medium text-ink">Pick an available slot ({timezone})</p>
                {groupedSlots.length === 0 ? (
                  <p className="mt-2 rounded-xl bg-surface-subtle p-4 text-xs text-muted">
                    No open slots in the next 7 days. Update working hours in Slot settings.
                  </p>
                ) : (
                  <div className="mt-2 max-h-56 space-y-3 overflow-y-auto rounded-2xl border border-line p-3">
                    {groupedSlots.slice(0, 5).map(([date, daySlots]) => (
                      <div key={date}>
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{date}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {daySlots.map((slot) => {
                            const active = selectedSlot === slot.start
                            return (
                              <button
                                key={slot.start}
                                type="button"
                                onClick={() => setSelectedSlot(slot.start)}
                                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                                  active
                                    ? 'bg-brand text-white'
                                    : 'border border-line bg-white text-ink hover:border-brand-mid'
                                }`}
                              >
                                {slot.label.split('·')[1]?.trim() || slot.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="block text-sm font-medium text-ink">
                Staff notes (optional)
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="First-time consultation, prefers female doctor…"
                  className="ui-field mt-1.5"
                />
              </label>

              <label className="flex items-center gap-2.5 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={sendConfirmationNow}
                  onChange={(e) => setSendConfirmationNow(e.target.checked)}
                  className="h-4 w-4 accent-brand"
                />
                Queue WhatsApp confirmation message immediately (plus 24h/2h reminders & follow-up)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBookingOpen(false)} className="ui-button-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={submitting || !selectedSlot} className="ui-button-primary disabled:opacity-50">
                  <UserRound size={15} />
                  {submitting ? 'Saving…' : rescheduleTarget ? 'Save new slot' : 'Confirm booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function KpiCard({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: number; detail: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5 card-shadow">
      <div className="flex items-center justify-between text-muted">
        <span className="text-xs font-semibold uppercase tracking-wider">{label}</span>
        <span className="text-brand">{icon}</span>
      </div>
      <p className="display-font mt-3 text-4xl text-ink">{value}</p>
      <p className="mt-1 text-xs text-subtle">{detail}</p>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-[#faf4e8] text-[#8a6925]',
    confirmed: 'bg-brand-soft text-brand',
    completed: 'bg-[#e8f0fa] text-[#28568a]',
    cancelled: 'bg-[#faece7] text-[#a64e3b]',
    no_show: 'bg-surface-subtle text-muted',
  }
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${styles[status] || styles.pending}`}>
      {status.replace('_', ' ')}
    </span>
  )
}

function ReminderStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    scheduled: 'bg-[#faf4e8] text-[#8a6925]',
    processing: 'bg-[#e8f0fa] text-[#28568a]',
    sent: 'bg-brand-soft text-brand',
    failed: 'bg-[#faece7] text-[#a64e3b]',
    cancelled: 'bg-surface-subtle text-muted',
  }
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${styles[status] || styles.scheduled}`}>
      {status}
    </span>
  )
}

function ModeCard({
  active,
  title,
  badge,
  description,
  onClick,
}: {
  active: boolean
  title: string
  badge: string
  description: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border p-4 text-left transition ${
        active ? 'border-brand bg-brand-soft/60 ring-2 ring-brand/15' : 'border-line bg-white hover:border-[#bccbc2]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-ink">{title}</span>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">
          {badge}
        </span>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted">{description}</p>
    </button>
  )
}
