import { createDecipheriv, createHash } from 'node:crypto'
import { DefaultAzureCredential } from '@azure/identity'
import { SecretClient } from '@azure/keyvault-secrets'

function sessionKey() {
  const secret = process.env.SESSION_SECRET ?? 'dev-only'
  return createHash('sha256').update(secret).digest()
}

export function decryptSecret(blob) {
  const buf = Buffer.from(blob, 'base64url')
  const iv = buf.subarray(0, 12)
  const tag = buf.subarray(12, 28)
  const data = buf.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', sessionKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

export async function resolveBotTokenFromConfig(config) {
  if (!config || config.demo) return null
  if (config.kvSecretName && process.env.KEY_VAULT_NAME) {
    const url = `https://${process.env.KEY_VAULT_NAME}.vault.azure.net`
    const client = new SecretClient(url, new DefaultAzureCredential())
    const secret = await client.getSecret(config.kvSecretName)
    return secret.value ?? null
  }
  if (config.botTokenEnc) {
    return decryptSecret(config.botTokenEnc)
  }
  return null
}