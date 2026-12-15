import { defineConfig } from '@playwright/test'

const baseURL = process.env.SWA_URL?.replace(/\/$/, '') ?? 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  retries: 0,
  use: {
    baseURL,
    locale: 'he-IL',
    screenshot: 'on',
    trace: 'off',
  },
  reporter: 'list',
})