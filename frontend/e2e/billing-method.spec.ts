import { expect, test } from '@playwright/test'
import { business, installBaseMocks, json } from './helpers'

const paymentDetails = {
  accountTitle: 'Demo Business Account',
  bank: 'Demo Bank Pakistan',
  accountNumber: '00012345678901',
  iban: 'PK00DEMO0000001234567890',
  raastId: '0300-0000000',
  isDemo: true,
  demoMethods: ['raast', 'bank_transfer'],
}

for (const scenario of [
  { label: 'Raast', method: 'raast', visible: '0300-0000000', hidden: 'Demo Bank Pakistan' },
  { label: 'Bank transfer', method: 'bank_transfer', visible: 'PK00DEMO0000001234567890', hidden: '0300-0000000' },
] as const) {
  test(`customer sees only ${scenario.label} details after selecting it`, async ({ page }) => {
    await installBaseMocks(page)
    let pending: Record<string, unknown> | null = null
    let requestedMethod = ''

    await page.route('**/api/businesses', (route) => json(route, { success: true, data: [business] }))
    await page.route('**/api/billing/business-1/info', (route) => json(route, {
      success: true,
      data: {
        subscription: { status: 'free', planId: null },
        usage: { messagesUsedThisMonth: 0, monthlyMessageLimit: 100, percentageUsed: 0 },
        billingCycleStart: new Date().toISOString(),
        manualPaymentDetails: paymentDetails,
      },
    }))
    await page.route('**/api/billing/business-1/payments', (route) => json(route, { success: true, data: pending ? [pending] : [] }))
    await page.route('**/api/billing/business-1/request-activation', async (route) => {
      requestedMethod = route.request().postDataJSON().paymentMethod
      pending = {
        id: 'payment-1',
        businessId: business.id,
        referenceId: 'INV-E2E-METHOD',
        planId: 'pilot',
        paymentMethod: requestedMethod,
        transactionRef: null,
        customerNotes: null,
        amount: 12000,
        currency: 'PKR',
        status: 'pending',
        verifiedBy: null,
        verifiedAt: null,
        rejectionReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      return json(route, { success: true, data: { payment: pending, paymentDetails, message: 'Created' } }, 201)
    })

    await page.goto('/dashboard/billing')
    await page.getByRole('button', { name: 'Select Managed Pilot' }).click()
    await page.getByRole('radio', { name: new RegExp(scenario.label, 'i') }).check({ force: true })
    await page.getByRole('button', { name: 'Create payment request' }).click()

    await expect(page.getByText(scenario.visible)).toBeVisible()
    await expect(page.getByText(scenario.hidden)).toHaveCount(0)
    await expect(page.getByText('Demo payment details only', { exact: false })).toBeVisible()
    await page.getByRole('button', { name: 'Submit payment evidence' }).click()
    await page.getByLabel('Payment date and time').click()
    await expect(page.getByRole('dialog', { name: 'Payment date and time picker' })).toBeVisible()
    expect(requestedMethod).toBe(scenario.method)
  })
}
