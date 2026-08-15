import { expect, test } from '@playwright/test'
import { business, installBaseMocks, json } from './helpers'

test('owner sends a simulator message and receives the grounded reply', async ({ page }) => {
  await installBaseMocks(page)
  let replied = false
  await page.route('**/api/businesses', (route) => json(route, { success: true, data: [business] }))
  await page.route('**/api/simulator/status', (route) => json(route, { success: true, data: { mode: 'preview', provider: 'Free preview engine', model: null, inputUsdPerMillionTokens: null, outputUsdPerMillionTokens: null, currentApiCostUsd: 0 } }))
  await page.route('**/api/conversations/business/business-1', (route) => json(route, { success: true, data: { data: [], pagination: { total: 0, page: 1, limit: 20, pages: 0 } } }))
  await page.route('**/api/simulator/message', (route) => { replied = true; return json(route, { success: true, data: { conversationId: 'conversation-1', mode: 'preview' } }, 201) })
  await page.route('**/api/conversations/conversation-1', (route) => json(route, { success: true, data: { id: 'conversation-1', messageHistory: replied ? [
    { id: 'm1', role: 'user', content: 'What is the Hydrafacial price?' },
    { id: 'm2', role: 'assistant', content: 'Hydrafacial: PKR 8,000.' },
  ] : [] } }))

  await page.goto('/dashboard/test-assistant')
  await expect(page.getByText('Free preview engine')).toBeVisible()
  await page.getByPlaceholder('Ask about services, prices, hours, location or booking…').fill('What is the Hydrafacial price?')
  await page.getByRole('button', { name: 'Send test message' }).click()
  await expect(page.getByText('Hydrafacial: PKR 8,000.')).toBeVisible()
})
