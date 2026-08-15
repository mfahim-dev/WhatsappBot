import { expect, test } from '@playwright/test'
import { business, installBaseMocks, json } from './helpers'

test('staff changes a lead from new to qualified', async ({ page }) => {
  await installBaseMocks(page)
  let status = 'new'
  const lead = () => ({ id: 'lead-1', businessId: business.id, conversationId: 'conversation-1', customerName: 'Sana', customerPhone: '923001234567', requestedService: 'Hydrafacial', preferredTime: null, status, notes: 'Asked to book', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
  await page.route('**/api/businesses', (route) => json(route, { success: true, data: [business] }))
  await page.route('**/api/conversations/business/business-1/leads**', (route) => json(route, { success: true, data: { data: [lead()], stats: { total: 1, open: status === 'qualified' ? 1 : 1, new: status === 'new' ? 1 : 0, contacted: 0, qualified: status === 'qualified' ? 1 : 0, won: 0, lost: 0 }, pagination: { total: 1, page: 1, limit: 50, pages: 1 } } }))
  await page.route('**/api/conversations/leads/lead-1', async (route) => { status = route.request().postDataJSON().status; return json(route, { success: true, data: lead() }) })

  await page.goto('/dashboard/leads')
  await page.getByRole('button', { name: /Sana/ }).click()
  await page.getByLabel('Pipeline stage').selectOption('qualified')
  await page.getByRole('button', { name: 'Save lead' }).click()
  await expect(page.getByLabel('Pipeline stage')).toHaveValue('qualified')
  expect(status).toBe('qualified')
})
