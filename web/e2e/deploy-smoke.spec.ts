import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const artifactDir = process.env.SWA_SCREENSHOT_DIR ?? path.join(process.cwd(), 'e2e-artifacts')

test.beforeAll(() => {
  fs.mkdirSync(artifactDir, { recursive: true })
})

test('home, chat, and live API from browser', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.locator('body')).toContainText(/JustUp|עוזר|OpenClaw/, { timeout: 30_000 })
  await page.screenshot({ path: path.join(artifactDir, 'home-welcome.png'), fullPage: true })

  await page.getByRole('button', { name: 'חשבון לדוגמה' }).click()
  await expect(page.locator('body')).toContainText(/שיחה|הודעה|נועם/, { timeout: 30_000 })
  await page.screenshot({ path: path.join(artifactDir, 'chat-screen.png'), fullPage: true })

  const apimBase = process.env.APIM_GATEWAY_URL?.replace(/\/$/, '')
  if (apimBase) {
    const health = await page.evaluate(async (base) => {
      const res = await fetch(`${base}/api/v1/health`)
      return { ok: res.ok, status: res.status, body: await res.text() }
    }, apimBase)
    expect(health.ok, `APIM health from browser: ${health.status} ${health.body}`).toBeTruthy()
  }

  if (errors.length) {
    throw new Error(`Console errors:\n${errors.join('\n')}`)
  }
})