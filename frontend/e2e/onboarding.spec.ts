import { expect, test } from '@playwright/test'
import { installBaseMocks, json } from './helpers'

test('owner completes guided onboarding with a structured service', async ({ page }) => {
  await installBaseMocks(page)
  let created: Record<string, unknown> | null = null
  await page.route('**/api/businesses', async (route) => {
    if (route.request().method() === 'POST') {
      created = route.request().postDataJSON()
      return json(route, { success: true, data: { ...created, id: 'business-new', setupCompletion: 100 } }, 201)
    }
    return json(route, { success: true, data: [] })
  })
  await page.route('**/api/businesses/business-new', async (route) => {
    const update = route.request().postDataJSON()
    created = { ...created, ...update }
    return json(route, { success: true, data: { ...created, id: 'business-new', setupCompletion: 100 } })
  })

  await page.goto('/dashboard/bot-config')
  await page.getByLabel('Business name').fill('North Clinic')
  await page.getByLabel('Short business description').fill('Aesthetic consultations and approved skin services.')
  await page.getByRole('button', { name: 'Save & continue' }).click()
  await page.getByRole('button', { name: 'Add service' }).click()
  await page.getByRole('textbox', { name: 'Service', exact: true }).fill('Hydrafacial')
  await page.getByRole('textbox', { name: 'Price', exact: true }).fill('PKR 8,000')
  await page.getByRole('textbox', { name: 'Description', exact: true }).fill('Consultation recommended')
  await page.getByRole('button', { name: 'Save & continue' }).click()
  await page.getByLabel('Business address').fill('Clifton, Karachi')
  await page.getByLabel('Opening hours').fill('Monday-Saturday: 10am-7pm')
  await page.getByRole('button', { name: 'Save & continue' }).click()
  await page.getByLabel('Lead or booking instructions').fill('Ask for name and preferred consultation time.')
  await page.getByRole('button', { name: 'Save & continue' }).click()
  await expect(page.getByText('Step 5 of 6')).toBeVisible()
  expect(created).toMatchObject({ name: 'North Clinic', structuredKnowledge: { services: [{ name: 'Hydrafacial', price: 'PKR 8,000' }] } })
})
