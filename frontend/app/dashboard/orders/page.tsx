'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  PackageCheck,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingDown,
  X,
  XCircle,
} from 'lucide-react'
import api from '@/lib/api'
import type { CodOrder, CodOrderStats, CodOrderStatus, StoreIntegration, StorePlatform } from '@shared/types'
import { useBusinessSelection } from '@/hooks/useBusinessSelection'
import { useInboxEvents } from '@/hooks/useInboxEvents'
import Select from '@/components/ui/Select'

type Tab = 'orders' | 'integrations'

const STATUS_TABS: Array<['all' | CodOrderStatus, string]> = [
  ['all', 'All orders'],
  ['pending', 'Pending'],
  ['confirmed', 'Confirmed'],
  ['address_updated', 'Address updated'],
  ['cancelled', 'Cancelled'],
]

const EMPTY_STATS: CodOrderStats = {
  total: 0,
  pending: 0,
  confirmed: 0,
  cancelled: 0,
  addressUpdated: 0,
  confirmationRate: 0,
  estimatedRtoSaved: 0,
  currency: 'PKR',
}

export default function CodOrdersPage() {
  const { businessId, business, loading: businessLoading, reloadBusinesses } = useBusinessSelection()
  const [tab, setTab] = useState<Tab>('orders')
  const [orders, setOrders] = useState<CodOrder[]>([])
  const [stats, setStats] = useState<CodOrderStats>(EMPTY_STATS)
  const [integrations, setIntegrations] = useState<StoreIntegration[]>([])
  const [statusFilter, setStatusFilter] = useState<'all' | CodOrderStatus>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copiedId, setCopiedId] = useState('')

  // Manual / test COD order modal
  const [modalOpen, setModalOpen] = useState(false)
  const [orderNumber, setOrderNumber] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [shippingAddress, setShippingAddress] = useState('')
  const [itemsSummary, setItemsSummary] = useState('')
  const [totalAmount, setTotalAmount] = useState('4500')
  const [submitting, setSubmitting] = useState(false)

  // Store integration form
  const [platform, setPlatform] = useState<StorePlatform>('shopify')
  const [storeName, setStoreName] = useState('')
  const [storeDomain, setStoreDomain] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [apiAccessToken, setApiAccessToken] = useState('')
  const [reminderDelayHours, setReminderDelayHours] = useState(4)
  const [autoSendConfirmation, setAutoSendConfirmation] = useState(true)
  const [savingStore, setSavingStore] = useState(false)

  const loadAll = useCallback(async (id: string) => {
    const [ordersRes, intRes]: any[] = await Promise.all([
      api.get(`/cod/business/${id}/orders`, {
        params: { status: statusFilter, search: search.trim() || undefined },
      }),
      api.get(`/cod/business/${id}/integrations`),
    ])
    setOrders(ordersRes.data?.orders || [])
    setStats(ordersRes.data?.stats || EMPTY_STATS)
    setIntegrations(intRes.data || [])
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
        if (active) setError('Could not load COD orders and store integrations.')
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => { active = false }
  }, [businessId, businessLoading, loadAll])

  useInboxEvents(businessId, {
    onOrder: () => { if (businessId) void loadAll(businessId) },
  })

  const enableCodMode = async () => {
    if (!businessId) return
    await api.patch(`/businesses/${businessId}`, { workflowMode: 'cod_confirmation' })
    setNotice('COD Order Confirmation workflow enabled for incoming WhatsApp replies.')
    await reloadBusinesses()
  }

  const handleCreateOrder = async (event: FormEvent) => {
    event.preventDefault()
    if (!businessId || submitting) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      await api.post(`/cod/business/${businessId}/orders`, {
        orderNumber,
        customerName,
        customerPhone,
        shippingAddress,
        itemsSummary,
        totalAmount: Number(totalAmount),
        currency: 'PKR',
        sendConfirmationNow: true,
      })
      setModalOpen(false)
      setOrderNumber(''); setCustomerName(''); setCustomerPhone(''); setShippingAddress(''); setItemsSummary('')
      setNotice('COD order created and WhatsApp confirmation + address verification queued.')
      await loadAll(businessId)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not create COD order.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleStatusChange = async (orderId: string, status: CodOrderStatus) => {
    if (!businessId) return
    setError('')
    setNotice('')
    try {
      await api.patch(`/cod/business/${businessId}/orders/${orderId}/status`, { status })
      setNotice(`Order marked as ${status.replace('_', ' ')} and synced to store (if configured).`)
      await loadAll(businessId)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not update order status.')
    }
  }

  const handleResend = async (orderId: string) => {
    if (!businessId) return
    setError('')
    setNotice('')
    try {
      await api.post(`/cod/business/${businessId}/orders/${orderId}/resend`)
      setNotice('WhatsApp COD confirmation re-queued for delivery.')
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not resend confirmation.')
    }
  }

  const handleSaveIntegration = async (event: FormEvent) => {
    event.preventDefault()
    if (!businessId || savingStore) return
    setSavingStore(true)
    setError('')
    setNotice('')
    try {
      await api.post(`/cod/business/${businessId}/integrations`, {
        platform,
        storeName,
        storeDomain,
        webhookSecret: webhookSecret || undefined,
        apiAccessToken: apiAccessToken || undefined,
        reminderDelayHours,
        autoSendConfirmation,
      })
      setWebhookSecret('')
      setApiAccessToken('')
      setNotice(`${platform === 'shopify' ? 'Shopify' : 'WooCommerce'} integration saved! Copy your webhook URL below.`)
      await loadAll(businessId)
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Could not save store integration.')
    } finally {
      setSavingStore(false)
    }
  }

  const copyWebhookUrl = async (item: StoreIntegration) => {
    if (!item.webhookUrl) return
    try {
      await navigator.clipboard.writeText(item.webhookUrl)
      setCopiedId(item.id)
      setTimeout(() => setCopiedId(''), 2000)
    } catch {
      // Ignore clipboard failure
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl">
        <p className="page-eyebrow">E-Commerce COD automation</p>
        <h1 className="page-title mt-2 text-4xl sm:text-5xl">COD order confirmation</h1>
        <div className="mt-7 grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-2xl bg-white card-shadow" />)}
        </div>
      </div>
    )
  }

  if (!businessId || !business) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 text-center card-shadow">
        <PackageCheck className="mx-auto text-brand" />
        <h1 className="page-title mt-5 text-4xl">Create your business first</h1>
        <p className="mt-3 text-muted">Configure your store profile before connecting Shopify or WooCommerce COD webhooks.</p>
        <Link href="/dashboard/bot-config" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-white">Open Business Setup</Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="page-eyebrow">Phase 2 e-commerce workflow</p>
          <h1 className="page-title mt-2 text-4xl sm:text-5xl">COD order confirmation</h1>
          <p className="page-copy mt-3 max-w-2xl text-sm">
            Automatically verify Shopify and WooCommerce Cash-on-Delivery orders on WhatsApp, catch fake orders before dispatch, and sync confirmed/cancelled status back to your store.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('integrations')} className="ui-button-secondary">
            <Store size={16} />Connect store
          </button>
          <button type="button" onClick={() => setModalOpen(true)} className="ui-button-primary">
            <Plus size={16} />Create test COD order
          </button>
        </div>
      </div>

      {business.workflowMode !== 'cod_confirmation' && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e5d7be] bg-[#faf4e8] px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 shrink-0 text-[#9a6b30]" size={18} />
            <div>
              <p className="text-sm font-semibold text-ink">COD Confirmation mode is currently off for {business.name}</p>
              <p className="mt-0.5 text-xs text-muted">Switch workflow mode to COD Confirmation so customer WhatsApp replies (1/CONFIRM, 2/CANCEL, ADDRESS:) update orders automatically.</p>
            </div>
          </div>
          <button type="button" onClick={() => void enableCodMode()} className="shrink-0 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white">
            Enable COD mode
          </button>
        </div>
      )}

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="flex items-center gap-2 rounded-2xl border border-[#cde1d5] bg-brand-soft px-5 py-3 text-sm text-[#276046]"><CheckCircle2 size={16} />{notice}</div>}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={<ShieldCheck size={18} />} label="Confirmation rate" value={`${stats.confirmationRate}%`} detail={`${stats.confirmed} confirmed · ${stats.cancelled} cancelled`} />
        <KpiCard icon={<TrendingDown size={18} />} label="Blocked fake COD" value={`${stats.currency} ${stats.estimatedRtoSaved.toLocaleString()}`} detail={`${stats.cancelled} cancelled before dispatch`} />
        <KpiCard icon={<PackageCheck size={18} />} label="Pending verification" value={String(stats.pending)} detail="Awaiting WhatsApp reply" />
        <KpiCard icon={<MapPin size={18} />} label="Address fixes" value={String(stats.addressUpdated)} detail="Corrected by customers on WhatsApp" />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === 'orders' ? 'bg-brand text-white card-shadow' : 'bg-white text-muted hover:bg-surface-subtle'}`}
        >
          <PackageCheck size={15} />COD Orders ({stats.total})
        </button>
        <button
          type="button"
          onClick={() => setTab('integrations')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === 'integrations' ? 'bg-brand text-white card-shadow' : 'bg-white text-muted hover:bg-surface-subtle'}`}
        >
          <Store size={15} />Shopify & WooCommerce ({integrations.length})
        </button>
      </div>

      {tab === 'orders' && (
        <section className="rounded-3xl border border-line bg-white p-5 card-shadow sm:p-7">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex flex-wrap gap-1.5">
              {STATUS_TABS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${statusFilter === key ? 'bg-brand text-white' : 'bg-surface-subtle text-muted hover:text-ink'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-72">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order #, customer, phone…" className="ui-field py-2 pl-10 text-sm" />
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {orders.length === 0 ? (
              <div className="rounded-2xl bg-surface-subtle px-6 py-12 text-center">
                <PackageCheck className="mx-auto text-brand-mid" size={28} />
                <h3 className="mt-3 font-semibold text-ink">No COD orders yet</h3>
                <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted">
                  Connect Shopify or WooCommerce in the Store tab, or create a test COD order to preview the WhatsApp confirmation and address verification flow.
                </p>
                <button type="button" onClick={() => setModalOpen(true)} className="ui-button-primary mt-5">
                  <Plus size={15} />Create test COD order
                </button>
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-line p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">{order.orderNumber}</span>
                      <OrderBadge status={order.status} />
                      <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold capitalize text-muted">{order.platform}</span>
                      <span className="text-sm font-semibold text-brand">{order.currency} {order.totalAmount.toLocaleString()}</span>
                    </div>
                    <p className="text-xs font-medium text-ink">
                      {order.customerName} · +{order.customerPhone}
                      {order.itemsSummary ? ` · ${order.itemsSummary}` : ''}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-muted">
                      <MapPin size={12} className="shrink-0 text-brand-mid" />
                      <span className="truncate">{order.shippingAddress}</span>
                    </p>
                    {order.syncedAt && <p className="text-[11px] text-brand">Synced to {order.platform} at {new Date(order.syncedAt).toLocaleTimeString()}</p>}
                    {order.syncError && <p className="text-[11px] text-red-700">Store sync warning: {order.syncError}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.status !== 'confirmed' && (
                      <button type="button" onClick={() => void handleStatusChange(order.id, 'confirmed')} className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand">
                        <Check size={13} />Confirm
                      </button>
                    )}
                    {order.status === 'pending' && (
                      <button type="button" onClick={() => void handleResend(order.id)} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink">
                        <Send size={12} />Resend
                      </button>
                    )}
                    {order.status !== 'cancelled' && (
                      <button type="button" onClick={() => void handleStatusChange(order.id, 'cancelled')} className="inline-flex items-center gap-1 rounded-full bg-[#faece7] px-3 py-1.5 text-xs font-semibold text-[#a64e3b]">
                        <XCircle size={13} />Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'integrations' && (
        <div className="grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
          <form onSubmit={handleSaveIntegration} className="space-y-4 rounded-3xl border border-line bg-white p-6 card-shadow">
            <h2 className="text-xl font-semibold text-ink">Connect Shopify or WooCommerce</h2>
            <p className="text-xs text-muted">Webhook secrets and API tokens are encrypted per-tenant at rest. We verify every incoming order webhook with HMAC-SHA256.</p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Store platform"
                value={platform}
                onChange={(v) => setPlatform(v as StorePlatform)}
                options={[
                  { value: 'shopify', label: 'Shopify' },
                  { value: 'woocommerce', label: 'WooCommerce' },
                ]}
              />
              <label className="block text-sm font-medium text-ink">
                Store name
                <input required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Lahore Attire Studio" className="ui-field mt-2" />
              </label>
            </div>

            <label className="block text-sm font-medium text-ink">
              Store domain
              <input required value={storeDomain} onChange={(e) => setStoreDomain(e.target.value)} placeholder={platform === 'shopify' ? 'yourstore.myshopify.com' : 'yourstore.pk'} className="ui-field mt-2" />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-ink">
                Webhook signing secret
                <input type="password" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} placeholder="From Shopify / WooCommerce webhooks" className="ui-field mt-2" />
              </label>
              <label className="block text-sm font-medium text-ink">
                Store API token (optional, for auto-sync)
                <input type="password" value={apiAccessToken} onChange={(e) => setApiAccessToken(e.target.value)} placeholder={platform === 'shopify' ? 'shpat_...' : 'ck_...:cs_...'} className="ui-field mt-2" />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-ink">
                Unconfirmed reminder delay (hours)
                <input type="number" min={1} max={24} value={reminderDelayHours} onChange={(e) => setReminderDelayHours(Number(e.target.value) || 4)} className="ui-field mt-2" />
              </label>
              <label className="flex items-center gap-2.5 self-end pb-3 text-xs font-medium text-ink">
                <input type="checkbox" checked={autoSendConfirmation} onChange={(e) => setAutoSendConfirmation(e.target.checked)} className="h-4 w-4 accent-brand" />
                Auto-send WhatsApp confirmation on new COD orders
              </label>
            </div>

            <button type="submit" disabled={savingStore} className="ui-button-primary">
              {savingStore ? 'Saving…' : 'Save store connection'}
            </button>
          </form>

          <section className="space-y-4 rounded-3xl border border-line bg-white p-6 card-shadow">
            <h3 className="text-lg font-semibold text-ink">Connected stores & webhook URLs</h3>
            {integrations.length === 0 ? (
              <p className="rounded-2xl bg-surface-subtle p-6 text-center text-xs text-muted">No stores connected yet. Save your Shopify or WooCommerce details on the left to generate your signed webhook URL.</p>
            ) : (
              integrations.map((item) => (
                <div key={item.id} className="rounded-2xl border border-line bg-surface-subtle/60 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{item.storeName}</span>
                    <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold capitalize text-brand">{item.platform}</span>
                  </div>
                  <p className="text-xs text-muted">{item.storeDomain} · Auto-sync: {item.hasApiAccessToken ? 'Enabled' : 'Webhook only'}</p>
                  {item.webhookUrl && (
                    <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2">
                      <code className="min-w-0 flex-1 truncate text-[11px] text-ink">{item.webhookUrl}</code>
                      <button type="button" onClick={() => void copyWebhookUrl(item)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand">
                        {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                        {copiedId === item.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                  <p className="text-[11px] text-subtle">
                    Paste this URL in {item.platform === 'shopify' ? 'Shopify Settings → Notifications → Webhooks (Order creation)' : 'WooCommerce → Settings → Advanced → Webhooks (Order created)'}.
                  </p>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 surface-shadow sm:p-8">
            <div className="flex items-center justify-between">
              <div>
                <p className="page-eyebrow">COD simulator</p>
                <h2 className="mt-1 text-2xl font-semibold text-ink">Create test COD order</h2>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="ui-icon-button" aria-label="Close modal"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateOrder} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">Order # (optional)<input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="#PK-1042" className="ui-field mt-1.5" /></label>
                <label className="block text-sm font-medium">Total (PKR)<input required type="number" min={1} value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} className="ui-field mt-1.5" /></label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">Customer name<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Bilal Ahmed" className="ui-field mt-1.5" /></label>
                <label className="block text-sm font-medium">WhatsApp phone<input required value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="03001234567" className="ui-field mt-1.5" /></label>
              </div>
              <label className="block text-sm font-medium">Items summary<input value={itemsSummary} onChange={(e) => setItemsSummary(e.target.value)} placeholder="1x Winter Linen Suit (Medium)" className="ui-field mt-1.5" /></label>
              <label className="block text-sm font-medium">Shipping address<textarea required rows={2} value={shippingAddress} onChange={(e) => setShippingAddress(e.target.value)} placeholder="House 14, Block C, DHA Phase 5, Lahore" className="ui-field mt-1.5" /></label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="ui-button-secondary">Cancel</button>
                <button type="submit" disabled={submitting} className="ui-button-primary">{submitting ? 'Creating…' : 'Create & queue WhatsApp'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function KpiCard({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5 card-shadow">
      <div className="flex items-center justify-between text-muted">
        <span className="text-xs font-semibold uppercase tracking-wider">{label}</span>
        <span className="text-brand">{icon}</span>
      </div>
      <p className="display-font mt-3 text-3xl text-ink">{value}</p>
      <p className="mt-1 text-xs text-subtle">{detail}</p>
    </div>
  )
}

function OrderBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-[#faf4e8] text-[#8a6925]',
    confirmed: 'bg-brand-soft text-brand',
    address_updated: 'bg-[#e8f0fa] text-[#28568a]',
    cancelled: 'bg-[#faece7] text-[#a64e3b]',
  }
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${styles[status] || styles.pending}`}>
      {status.replace('_', ' ')}
    </span>
  )
}
