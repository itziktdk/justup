import { DefaultAzureCredential } from '@azure/identity'
import { SecretClient } from '@azure/keyvault-secrets'

export type OAuthProvider = 'google' | 'microsoft'

export type ScopeLine = { scope: string; labelHe: string }

export const GOOGLE_SCOPES: ScopeLine[] = [
  { scope: 'https://www.googleapis.com/auth/gmail.readonly', labelHe: 'קריאת הודעות ב־Gmail' },
  { scope: 'https://www.googleapis.com/auth/gmail.send', labelHe: 'שליחת דוא״ל ב־Gmail (רק אחרי אישורכם בשיחה)' },
  { scope: 'https://www.googleapis.com/auth/calendar', labelHe: 'צפייה ויצירת אירועים ביומן Google' },
  { scope: 'https://www.googleapis.com/auth/drive.readonly', labelHe: 'צפייה בקבצים ב־Google Drive' },
]

export const MICROSOFT_SCOPES: ScopeLine[] = [
  { scope: 'offline_access', labelHe: 'גישה מתמשכת (רענון אסימון)' },
  { scope: 'openid', labelHe: 'זיהוי בסיסי' },
  { scope: 'profile', labelHe: 'שם ופרופיל' },
  { scope: 'email', labelHe: 'כתובת דוא״ל' },
  { scope: 'Mail.Read', labelHe: 'קריאת דוא״ל ב־Outlook' },
  { scope: 'Mail.Send', labelHe: 'שליחת דוא״ל (רק אחרי אישורכם בשיחה)' },
  { scope: 'Calendars.ReadWrite', labelHe: 'צפייה ויצירת אירועים ביומן' },
  { scope: 'Files.Read', labelHe: 'צפייה בקבצים ב־OneDrive' },
]

const KV_SECRET_NAMES: Record<OAuthProvider, { id: string; secret: string }> = {
  google: { id: 'google-oauth-client-id', secret: 'google-oauth-client-secret' },
  microsoft: { id: 'ms-oauth-client-id', secret: 'ms-oauth-client-secret' },
}

let secretCache: Partial<Record<string, string>> = {}

function isUsableSecretValue(value: string | null | undefined): value is string {
  return Boolean(value && value.trim() && value !== 'OWNER_MUST_REPLACE')
}

function kvUrl(): string | null {
  const name = process.env.KEY_VAULT_NAME?.trim()
  if (!name) return null
  return `https://${name}.vault.azure.net`
}

async function readKvSecret(name: string): Promise<string | null> {
  if (secretCache[name]) return secretCache[name]!
  const url = kvUrl()
  if (!url) return null
  try {
    const client = new SecretClient(url, new DefaultAzureCredential())
    const res = await client.getSecret(name)
    const value = res.value?.trim()
    if (!isUsableSecretValue(value)) return null
    secretCache[name] = value
    return value
  } catch {
    return null
  }
}

export function oauthCallbackBase(): string {
  return (
    process.env.PLUGIN_OAUTH_CALLBACK_BASE?.replace(/\/$/, '') ??
    'https://apim-justup-prod.azure-api.net/api/v1/plugins'
  )
}

export function oauthRedirectUri(provider: OAuthProvider): string {
  return `${oauthCallbackBase()}/${provider}/callback`
}

function envOAuth(provider: OAuthProvider): { id: string | null; secret: string | null } {
  if (provider === 'google') {
    return {
      id: isUsableSecretValue(process.env.GOOGLE_OAUTH_CLIENT_ID) ? process.env.GOOGLE_OAUTH_CLIENT_ID.trim() : null,
      secret: isUsableSecretValue(process.env.GOOGLE_OAUTH_CLIENT_SECRET)
        ? process.env.GOOGLE_OAUTH_CLIENT_SECRET.trim()
        : null,
    }
  }
  return {
    id: isUsableSecretValue(process.env.MS_OAUTH_CLIENT_ID) ? process.env.MS_OAUTH_CLIENT_ID.trim() : null,
    secret: isUsableSecretValue(process.env.MS_OAUTH_CLIENT_SECRET) ? process.env.MS_OAUTH_CLIENT_SECRET.trim() : null,
  }
}

export async function oauthClientConfig(provider: OAuthProvider): Promise<
  | { ready: true; clientId: string; clientSecret: string }
  | { ready: false; reason: 'missing_kv' | 'missing_secrets' }
> {
  const names = KV_SECRET_NAMES[provider]
  const fromEnv = envOAuth(provider)
  const clientId = fromEnv.id ?? (await readKvSecret(names.id))
  const clientSecret = fromEnv.secret ?? (await readKvSecret(names.secret))
  if (!clientId || !clientSecret) {
    return { ready: false, reason: kvUrl() || fromEnv.id ? 'missing_secrets' : 'missing_kv' }
  }
  return { ready: true, clientId, clientSecret }
}

export function brokerSecret(): string {
  return process.env.PLUGIN_BROKER_SECRET ?? process.env.SESSION_SECRET ?? 'dev-only'
}

export function scopesForProvider(provider: OAuthProvider): ScopeLine[] {
  return provider === 'google' ? GOOGLE_SCOPES : MICROSOFT_SCOPES
}

export function scopeValues(provider: OAuthProvider): string[] {
  return scopesForProvider(provider).map((s) => s.scope)
}