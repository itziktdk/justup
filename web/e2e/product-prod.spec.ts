import { test, expect } from '@playwright/test'

const run = process.env.PRODUCT_E2E === '1'
const baseURL = process.env.SWA_URL ?? 'https://gray-sky-0a12e4203.4.azurestaticapps.net'

test.describe('production product E2E', () => {
  test.skip(!run, 'Set PRODUCT_E2E=1 to run against production')

  test('signup → assistant → Hebrew chat → relogin', async ({ page }) => {
    const email = `e2e+${Date.now()}@justup.ai.test`
    const password = 'TestPassw0rd!e2e'

    await page.goto(`${baseURL}/#/signup`)
    await page.getByPlaceholder('השם הפרטי').fill('בדיקה')
    await page.getByPlaceholder('name@email.com').fill(email)
    await page.getByPlaceholder('לפחות 10 תווים').fill(password)
    await page.getByRole('button', { name: 'תקימו לי עוזר' }).click()

    await expect(page).toHaveURL(/#\/provision/, { timeout: 30_000 })
    await page.getByRole('button', { name: /לשיחה/ }).click({ timeout: 120_000 })

    await page.getByRole('textbox').fill('שלום, מה שלומך היום?')
    await page.getByRole('button', { name: 'שליחה' }).click()
    await expect(page.getByText(/שלום|היי|בוקר|ערב/i)).toBeVisible({ timeout: 90_000 })

    await page.screenshot({ path: process.env.E2E_SHOT_CHAT ?? '/tmp/e2e-chat.png', fullPage: true })

    await page.goto(`${baseURL}/#/settings`)
    await page.getByRole('button', { name: 'יציאה' }).click()
    await page.getByRole('button', { name: 'יציאה' }).click() // confirm dialog

    await page.goto(`${baseURL}/#/login`)
    await page.locator('input[type="email"]').fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'כניסה' }).click()

    await expect(page).toHaveURL(/#\/chat/, { timeout: 30_000 })
    await expect(page.getByText('שלום, מה שלומך היום?')).toBeVisible()
  })
})