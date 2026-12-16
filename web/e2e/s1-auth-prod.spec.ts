import { test, expect } from '@playwright/test'

const baseURL = process.env.SWA_URL ?? 'https://gray-sky-0a12e4203.4.azurestaticapps.net'

test('S1 production signup session logout login', async ({ page }) => {
  const email = `s1+${Date.now()}@justup.ai.test`
  const password = 'TestPassw0rd!s1'

  await page.goto(`${baseURL}/#/signup`)
  await page.screenshot({ path: '/opt/cursor/artifacts/s1-01-signup.png', fullPage: true })
  await page.getByPlaceholder('השם הפרטי').fill('בדיקה')
  await page.getByPlaceholder('name@email.com').fill(email)
  await page.getByPlaceholder('לפחות 10 תווים').fill(password)
  await page.getByRole('button', { name: /תקימו לי עוזר/ }).click()

  await expect(page).toHaveURL(/#\/provision/, { timeout: 60_000 })
  await page.screenshot({ path: '/opt/cursor/artifacts/s1-02-provision.png', fullPage: true })

  await page.getByRole('button', { name: /לשיחה|דלגו/ }).click({ timeout: 180_000 })
  await expect(page).toHaveURL(/#\/chat/, { timeout: 60_000 })
  await page.screenshot({ path: '/opt/cursor/artifacts/s1-03-chat.png', fullPage: true })

  await page.goto(`${baseURL}/#/settings`)
  await page.locator('#main').getByRole('button', { name: 'יציאה' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'יציאה' }).click()
  await page.screenshot({ path: '/opt/cursor/artifacts/s1-04-logout.png', fullPage: true })

  await page.goto(`${baseURL}/#/login`)
  await page.locator('input[type="email"]').fill(email)
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: 'כניסה' }).click()
  await expect(page).toHaveURL(/#\/chat/, { timeout: 60_000 })
  await page.screenshot({ path: '/opt/cursor/artifacts/s1-05-relogin.png', fullPage: true })
})