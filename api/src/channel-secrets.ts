import { DefaultAzureCredential } from '@azure/identity'
import { SecretClient } from '@azure/keyvault-secrets'
import { encryptSecret, decryptSecret } from './crypto.js'

function kvUrl(): string | null {
  const name = process.env.KEY_VAULT_NAME?.trim()
  if (!name) return null
  return `https://${name}.vault.azure.net`
}

function telegramSecretName(assistantId: string): string {
  return `telegram-bot-${assistantId.replace(/-/g, '')}`
}

export type StoredBotTokenMeta =
  | { mode: 'kv'; kvSecretName: string }
  | { mode: 'local'; botTokenEnc: string }

export async function storeBotToken(assistantId: string, token: string): Promise<StoredBotTokenMeta> {
  const url = kvUrl()
  if (url) {
    const client = new SecretClient(url, new DefaultAzureCredential())
    const kvSecretName = telegramSecretName(assistantId)
    await client.setSecret(kvSecretName, token, { contentType: 'text/plain' })
    return { mode: 'kv', kvSecretName }
  }
  return { mode: 'local', botTokenEnc: encryptSecret(token) }
}

export async function deleteBotToken(assistantId: string, meta: { kvSecretName?: string }): Promise<void> {
  if (meta.kvSecretName && kvUrl()) {
    const client = new SecretClient(kvUrl()!, new DefaultAzureCredential())
    await client.beginDeleteSecret(meta.kvSecretName).catch(() => undefined)
    return
  }
  void assistantId
}

/** Used in tests and for provisioner parity (documented env: same SESSION_SECRET). */
export function decryptStoredToken(meta: { botTokenEnc?: string }, enc?: string): string {
  const blob = enc ?? meta.botTokenEnc
  if (!blob) throw new Error('missing encrypted bot token')
  return decryptSecret(blob)
}