import { expect, test } from '@playwright/test'
import { json } from './helpers'

test('website owner signs in and confirms a manual payment', async ({ page }) => {
  let approved = false
  const admin = { id: 'admin-1', email: 'owner@platform.test', fullName: 'Website Owner', role: 'ADMIN' }
  const payment = {
    id: 'payment-1',
    businessId: 'business-1',
    referenceId: 'INV-E2E-1',
    planId: 'pilot',
    paymentMethod: 'raast',
    transactionRef: 'RAAST-987654',
    payerName: 'E2E Customer',
    paidAt: new Date().toISOString(),
    paidAmount: 12000,
    proofFileName: 'receipt.png',
    proofMimeType: 'image/png',
    hasPaymentProof: true,
    customerNotes: null,
    amount: 12000,
    currency: 'PKR',
    status: 'pending',
    verifiedBy: null,
    verifiedAt: null,
    rejectionReason: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    business: { id: 'business-1', name: 'E2E Clinic', industry: 'aesthetic_clinic', user: { id: 'user-1', email: 'clinic@test.test', fullName: 'Clinic Owner' } },
  }

  await page.route('**/api/auth/admin-login', (route) => json(route, { success: true, data: { user: admin } }))
  await page.route('**/api/auth/admin-me', (route) => json(route, { success: true, data: { user: admin } }))
  await page.route('**/api/admin/usage/overview', (route) => json(route, { success: true, data: { totalBusinesses: 1, activeBusinesses: 0, pendingPaymentsCount: 1, totalAiRepliesThisMonth: 0, estimatedMrrPkr: 0, activePlanBreakdown: { free: 1, pilot: 0, growth: 0 } } }))
  await page.route('**/api/admin/payments/pending', (route) => json(route, { success: true, data: approved ? [] : [payment] }))
  await page.route('**/api/admin/payments/payment-1/verify', async (route) => {
    approved = true
    return json(route, { success: true, data: { payment: { ...payment, status: 'succeeded' } } })
  })
  await page.route('**/api/admin/payments/payment-1/proof', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('receipt') }))

  await page.goto('/admin/login')
  await page.getByLabel('Admin Email Address').fill(admin.email)
  await page.getByLabel('Owner Password').fill('StrongPassword123!')
  await page.getByRole('button', { name: 'Sign in to Control Center' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  await page.getByRole('link', { name: 'Payments' }).click()
  await expect(page.getByText('RAAST-987654')).toBeVisible()
  await page.getByRole('button', { name: 'Review' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Verify funds and activate' }).click()
  await expect(page.getByText('E2E Clinic activated successfully.')).toBeVisible()
  expect(approved).toBe(true)
})
