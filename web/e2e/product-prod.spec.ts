import { test, expect } from '@playwright/test'

const baseURL = process.env.SWA_URL ?? 'https://gray-sky-0a12e4203.4.azurestaticapps.net'

test.describe('production product E2E', () => {
  test('signup → assistant → Hebrew chat → relogin', async ({ page }) => {
    const email = `e2e+${Date.now()}@justup.ai.test`
    const password = 'TestPassw0rd!e2e'

    test.setTimeout(600_000)
    await page.goto(`${baseURL}/#/signup`)
    const shot = (name: string) => {
      const paths = [`/cursor/stores/self/artifacts/${name}`, `/opt/cursor/artifacts/${name}`]
      return Promise.all(paths.map((p) => page.screenshot({ path: p, fullPage: true })))
    }
    await shot('e2e-01-signup.png')
    await page.getByPlaceholder('השם הפרטי').fill('בדיקה')
    await page.getByPlaceholder('name@email.com').fill(email)
    await page.getByPlaceholder('לפחות 10 תווים').fill(password)
    await page.getByRole('button', { name: 'תקימו לי עוזר' }).click()

    await expect(page).toHaveURL(/#\/provision/, { timeout: 60_000 })
    await shot('e2e-02-provision.png')
    await page.getByRole('button', { name: /לשיחה|דלגו/ }).click({ timeout: 300_000 })

    const input = page.locator('textarea').first()
    await input.fill('שלום, מה שלומך היום?')
    await page.getByRole('button', { name: /שליחה|שלח/ }).click()
    await expect(page.locator('.msg.assistant, .message.assistant, [data-role="assistant"]').last()).toBeVisible({
      timeout: 180_000,
    })
    await shot('e2e-03-chat.png')

    await page.goto(`${baseURL}/#/channels`)
    await expect(page.getByRole('heading', { name: 'איפה עוד אפשר לדבר' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('יוצרים בוט ב־BotFather')).toBeVisible()
    await shot('e2e-04-telegram.png')

    await page.goto(`${baseURL}/#/settings`)
    await page.locator('#main').getByRole('button', { name: 'יציאה' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'יציאה' }).click()

    await page.goto(`${baseURL}/#/login`)
    await page.locator('input[type="email"]').fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'כניסה' }).click()

    await expect(page).toHaveURL(/#\/(chat|provision)/, { timeout: 60_000 })
    if (page.url().includes('/provision')) {
      await page.getByRole('button', { name: /לשיחה|דלגו/ }).click({ timeout: 120_000 })
    }
    await expect(page).toHaveURL(/#\/chat/, { timeout: 60_000 })
    await expect(page.locator('textarea').first()).toBeVisible({ timeout: 30_000 })
    await shot('e2e-05-relogin.png')
  })
})