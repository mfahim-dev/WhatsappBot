import { expect, test } from '@playwright/test'
import { business, installBaseMocks, json } from './helpers'

async function expectNoPageOverflow(page: import('@playwright/test').Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1)
}

for (const viewport of [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 1000 },
] as const) {
  test(`public and authentication pages fit a ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize(viewport)
    for (const path of ['/', '/login', '/signup', '/privacy', '/terms']) {
      await page.goto(path)
      await expectNoPageOverflow(page)
      await expect(page.getByRole('contentinfo')).toBeVisible()
      if (viewport.name === 'phone' && path === '/') {
        await page.getByRole('button', { name: 'Open navigation menu' }).click()
        await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible()
        await page.getByRole('button', { name: 'Close navigation menu' }).click()
      }
    }
  })
}

test('lead analytics and dashboard navigation fit a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installBaseMocks(page)
  const now = new Date().toISOString()
  const lead = { id: 'lead-1', businessId: business.id, conversationId: 'conversation-1', customerName: 'Sana', customerPhone: '923001234567', requestedService: 'Hydrafacial Signature', preferredTime: null, status: 'new', notes: 'Asked to book', createdAt: now, updatedAt: now }
  await page.route('**/api/businesses', (route) => json(route, { success: true, data: [business] }))
  await page.route('**/api/conversations/business/business-1/leads**', (route) => json(route, { success: true, data: { data: [lead], stats: { total: 1, open: 1, new: 1, contacted: 0, qualified: 0, won: 0, lost: 0 }, pagination: { total: 1, page: 1, limit: 50, pages: 1 } } }))
  await page.route('**/api/conversations/business/business-1/leads/analytics**', (route) => json(route, { success: true, data: { periodDays: 30, totalLeads: 1, previousPeriodLeads: 0, growthRate: null, leadToWinRate: 0, closedWinRate: 0, qualificationRate: 0, needsFollowUp: 0, statusCounts: { total: 1, open: 1, new: 1, contacted: 0, qualified: 0, won: 0, lost: 0 }, leadsPerDay: [{ date: now.slice(0, 10), count: 1 }], topServices: [{ service: 'Hydrafacial Signature', count: 1, percentage: 100 }] } }))

  await page.goto('/dashboard/leads')
  await expect(page.getByRole('heading', { name: 'Customer leads' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Dashboard navigation' })).toBeVisible()
  await expectNoPageOverflow(page)
})

test('owner console fits a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/auth/admin-me', (route) => json(route, { success: true, data: { user: { id: 'admin-1', email: 'owner@example.com', fullName: 'Website Owner', role: 'ADMIN' } } }))
  await page.route('**/api/admin/usage/overview', (route) => json(route, { success: true, data: { estimatedMrrPkr: 0, activeBusinesses: 0, totalBusinesses: 1, totalAiRepliesThisMonth: 0, pendingPaymentsCount: 0 } }))
  await page.route('**/api/admin/payments/pending', (route) => json(route, { success: true, data: [] }))

  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Admin Control Center' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Owner navigation' })).toBeVisible()
  await expectNoPageOverflow(page)
})
