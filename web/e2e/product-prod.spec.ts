import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { recordSyntheticEmail } from './ci-synthetic-emails.js'

const baseURL = process.env.SWA_URL ?? 'https://gray-sky-0a12e4203.4.azurestaticapps.net'
const STORE_ARTIFACT_DIR = '/cursor/stores/self/artifacts'
const CI_ARTIFACT_DIR = process.env.E2E_ARTIFACT_DIR ?? '/opt/cursor/artifacts'

function ensureArtifactDirs(): { primary: string; screenshotPaths: (name: string) => string[] } {
  mkdirSync(CI_ARTIFACT_DIR, { recursive: true })
  const dirs = [CI_ARTIFACT_DIR]
  try {
    mkdirSync(STORE_ARTIFACT_DIR, { recursive: true })
    dirs.push(STORE_ARTIFACT_DIR)
  } catch {
    // GitHub Actions runners cannot write agent store paths
  }
  const primary = dirs.includes(STORE_ARTIFACT_DIR) ? STORE_ARTIFACT_DIR : CI_ARTIFACT_DIR
  return {
    primary,
    screenshotPaths: (name) => dirs.map((d) => `${d}/${name}`),
  }
}

const { primary: ARTIFACT_DIR, screenshotPaths } = ensureArtifactDirs()

async function tenantFromPage(page: import('@playwright/test').Page) {
  return page.evaluate(async () => {
    const assistants = (await fetch('/api/v1/assistants', { credentials: 'include' }).then((r) => r.json())) as {
      assistants?: { id: string }[]
    }
    const id = assistants.assistants?.[0]?.id
    if (!id) return null
    const tenant = (await fetch(`/api/v1/assistants/${id}/tenant`, { credentials: 'include' }).then((r) =>
      r.json(),
    )) as { tenant?: { status?: string; namespace?: string; lastError?: string } }
    return { assistantId: id, tenant: tenant.tenant }
  })
}

test.describe('production product E2E', () => {
  test('signup → assistant → Hebrew chat → relogin', async ({ page }) => {
    const email = `e2e+${Date.now()}@justup.ai.test`
    recordSyntheticEmail(email)
    const password = 'TestPassw0rd!e2e'
    const userMsg = 'שלום, מה שלומך היום?'

    test.setTimeout(900_000)

    const shot = (name: string) =>
      Promise.all(screenshotPaths(name).map((p) => page.screenshot({ path: p, fullPage: true })))

    await page.goto(`${baseURL}/#/signup`)
    await page.getByPlaceholder('השם הפרטי').fill('בדיקה')
    await page.getByPlaceholder('name@email.com').fill(email)
    await page.getByPlaceholder('לפחות 10 תווים').fill(password)
    await shot('e2e-01-signup.png')
    await page.getByRole('button', { name: 'תקימו לי עוזר' }).click()

    await expect(page).toHaveURL(/#\/provision/, { timeout: 120_000 })

    let tenantInfo = await tenantFromPage(page)
    try {
      await expect
        .poll(
          async () => {
            tenantInfo = await tenantFromPage(page)
            return tenantInfo?.tenant?.status ?? 'missing'
          },
          { timeout: 600_000, intervals: [5000] },
        )
        .toBe('ready')
    } catch (err) {
      tenantInfo = await tenantFromPage(page)
      writeFileSync(
        `${ARTIFACT_DIR}/e2e-tenant-status.txt`,
        `email=${email}\nassistantId=${tenantInfo?.assistantId}\nnamespace=${tenantInfo?.tenant?.namespace}\nstatus=${tenantInfo?.tenant?.status}\nlastError=${tenantInfo?.tenant?.lastError ?? ''}\n`,
        'utf8',
      )
      await shot('e2e-02-provision.png')
      throw err
    }

    tenantInfo = await tenantFromPage(page)
    writeFileSync(
      `${ARTIFACT_DIR}/e2e-tenant-status.txt`,
      `email=${email}\nassistantId=${tenantInfo?.assistantId}\nnamespace=${tenantInfo?.tenant?.namespace}\nstatus=${tenantInfo?.tenant?.status}\n`,
      'utf8',
    )

    const readyBtn = page.getByRole('button', { name: 'לשיחה הראשונה' })
    await expect(readyBtn).toBeEnabled({ timeout: 120_000 })
    await shot('e2e-02-provision.png')
    await readyBtn.click()

    await expect(page).toHaveURL(/#\/chat/, { timeout: 60_000 })
    const input = page.locator('textarea#composer, textarea').first()
    await expect(input).toBeVisible({ timeout: 30_000 })

    const assistantBefore = await page.locator('article.msg.assistant').count()
    const chatWait = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/assistants\/[^/]+\/chat/.test(res.url()) &&
        res.status() === 200,
      { timeout: 300_000 },
    )
    await input.fill(userMsg)
    await page.getByRole('button', { name: 'שליחה' }).click()
    const chatRes = await chatWait
    const chatBody = (await chatRes.json()) as { reply?: string; source?: string }
    expect(chatBody.source).toBe('tenant')
    expect(chatBody.reply?.trim().length).toBeGreaterThan(4)
    expect(chatBody.reply).toMatch(/[א-ת]/)

    await page.waitForFunction(
      ({ before }) => document.querySelectorAll('article.msg.assistant').length > before,
      { before: assistantBefore },
      { timeout: 60_000 },
    )

    const replyText = chatBody.reply ?? (await page.locator('article.msg.assistant').last().locator('.assist-body').innerText())
    writeFileSync(`${ARTIFACT_DIR}/e2e-chat-reply.txt`, `email=${email}\nsource=${chatBody.source}\nreply=${replyText}\n`, 'utf8')
    await shot('e2e-03-chat.png')

    await page.goto(`${baseURL}/#/channels`)
    await expect(page.getByRole('heading', { name: 'איפה עוד אפשר לדבר' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('יוצרים בוט ב־BotFather')).toBeVisible()
    await shot('e2e-04-telegram.png')

    await page.goto(`${baseURL}/#/plugins`)
    await expect(page.getByRole('heading', { name: 'יכולות לעוזר' })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'הפעלה' }).click()
    await shot('e2e-04b-plugins.png')

    const oauthShape = await page.evaluate(async () => {
      const assistants = (await fetch('/api/v1/assistants', { credentials: 'include' }).then((r) => r.json())) as {
        assistants?: { id: string }[]
      }
      const assistantId = assistants.assistants?.[0]?.id
      const webRes = await fetch(`/api/v1/plugins/assistants/${assistantId}/web-browsing`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      })
      const connect = await fetch('/api/v1/plugins/google/connect', {
        method: 'POST',
        credentials: 'include',
        body: '{}',
      }).then((r) => r.json())
      return { webOk: webRes.ok, connect: connect as { authUrl?: string; availability?: string } }
    })
    expect(oauthShape.webOk).toBe(true)
    if (oauthShape.connect.authUrl) {
      const auth = new URL(oauthShape.connect.authUrl)
      expect(auth.protocol).toBe('https:')
      expect(auth.searchParams.get('code_challenge')).toBeTruthy()
      expect(auth.searchParams.get('code_challenge_method')).toBe('S256')
    } else {
      expect(oauthShape.connect.availability).toBe('coming_soon')
    }

    await page.goto(`${baseURL}/#/chat`)
    await expect(page.locator('textarea').first()).toBeVisible({ timeout: 30_000 })
    const webMsg =
      'השתמש בכלי גלישה ברשת (web_fetch) ומשוך כותרת אחת מעמוד הבית של ynet.co.il. ענה בעברית ובמשפט אחד.'
    const webChatWait = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/assistants\/[^/]+\/chat/.test(res.url()) &&
        res.status() === 200,
      { timeout: 420_000 },
    )
    await page.locator('textarea').first().fill(webMsg)
    await page.getByRole('button', { name: 'שליחה' }).click()
    const webChatRes = await webChatWait
    const webChatBody = (await webChatRes.json()) as { reply?: string; source?: string }
    expect(webChatBody.source).toBe('tenant')
    expect(webChatBody.reply).toMatch(/[א-ת]/)
    await shot('e2e-04c-web-chat.png')

    await page.goto(`${baseURL}/#/settings`)
    await page.locator('#main').getByRole('button', { name: 'יציאה' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'יציאה' }).click()

    await page.goto(`${baseURL}/#/login`)
    await page.locator('input[type="email"]').fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'כניסה' }).click()

    await expect(page).toHaveURL(/#\/(chat|provision)/, { timeout: 60_000 })
    if (page.url().includes('/provision')) {
      await expect.poll(async () => (await tenantFromPage(page))?.tenant?.status, { timeout: 300_000 }).toBe('ready')
      const reloginReady = page.getByRole('button', { name: 'לשיחה הראשונה' })
      await expect(reloginReady).toBeEnabled({ timeout: 120_000 })
      await reloginReady.click()
    }
    await expect(page).toHaveURL(/#\/chat/, { timeout: 60_000 })
    await expect(page.locator('textarea').first()).toBeVisible({ timeout: 30_000 })
    await shot('e2e-05-relogin.png')
  })
})