import { Page, Route } from '@playwright/test'

export const business = {
  id: 'business-1', userId: 'user-1', name: 'E2E Aesthetics', industry: 'aesthetic_clinic',
  assistantName: 'Clinic Assistant', whatsappPhoneNumber: null, isBotPaused: false,
  messagesUsedThisMonth: 0, monthlyMessageLimit: 100, setupCompletion: 100,
  _count: { conversations: 1, leads: 1 },
}

export async function installBaseMocks(page: Page) {
  await page.addInitScript(() => {
    class TestEventSource {
      addEventListener() {}
      close() {}
    }
    Object.defineProperty(window, 'EventSource', { value: TestEventSource })
  })
  await page.route('**/api/auth/me', (route) => json(route, { success: true, data: { id: 'user-1', email: 'owner@example.com', fullName: 'Owner' } }))
}

export function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}
