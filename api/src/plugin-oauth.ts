import { createHash, randomBytes } from 'node:crypto'
import { encryptPluginToken, decryptPluginToken } from './plugin-tokens-crypto.js'

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

export function generateOAuthState(): string {
  return randomBytes(24).toString('base64url')
}

export function encryptRefreshToken(refreshToken: string): string {
  return encryptPluginToken(refreshToken)
}

export function decryptRefreshToken(blob: string): string {
  return decryptPluginToken(blob)
}

export function buildGoogleAuthUrl(params: {
  clientId: string
  redirectUri: string
  state: string
  codeChallenge: string
  scopes: string[]
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', params.scopes.join(' '))
  url.searchParams.set('state', params.state)
  url.searchParams.set('code_challenge', params.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  return url.toString()
}

export function buildMicrosoftAuthUrl(params: {
  clientId: string
  redirectUri: string
  state: string
  codeChallenge: string
  scopes: string[]
}): string {
  const url = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', params.scopes.join(' '))
  url.searchParams.set('state', params.state)
  url.searchParams.set('code_challenge', params.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('response_mode', 'query')
  return url.toString()
}