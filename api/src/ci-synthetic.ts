/** Emails reserved for production deploy smoke / E2E — never real customer domains. */
const SYNTHETIC_CI_EMAIL_PATTERNS: RegExp[] = [
  /^smoke-signup(\+[^@]+)?@justup\.ai\.test$/,
  /^(e2e|s1)\+[^@]+@justup\.ai\.test$/,
  /^ci-tenant-[^@]+@justup\.test$/,
  /^e2e-[^@]+@justup\.test$/,
]

export function normalizeSyntheticEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isSyntheticCiEmail(email: string): boolean {
  const normalized = normalizeSyntheticEmail(email)
  return SYNTHETIC_CI_EMAIL_PATTERNS.some((pattern) => pattern.test(normalized))
}