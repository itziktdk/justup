import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/** Record deploy E2E signup addresses for workflow teardown (see infra/scripts/ci-cleanup-synthetic-tenants.sh). */
export function recordSyntheticEmail(email: string): void {
  const file =
    process.env.CI_SYNTHETIC_EMAILS_FILE ??
    `${process.env.GITHUB_WORKSPACE ?? '..'}/.ci-synthetic-emails.txt`
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, `${email.trim().toLowerCase()}\n`, 'utf8')
}