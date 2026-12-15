import { defineConfig } from '@playwright/test'

const baseURL = process.env.SWA_URL?.replace(/\/$/, '') ?? 'https://gray-sky-0a12e4203.4.azurestaticapps.net'

export default defineConfig({
  testDir: './e2e',
  timeout: 600_000,
  retries: 0,
  use: {
    baseURL,
    locale: 'he-IL',
    screenshot: 'on',
  },
  reporter: 'list',
})