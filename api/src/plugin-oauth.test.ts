import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  buildGoogleAuthUrl,
  buildMicrosoftAuthUrl,
  encryptRefreshToken,
  generatePkcePair,
  decryptRefreshToken,
} from './plugin-oauth.js'

test('PKCE challenge matches verifier', () => {
  const { verifier, challenge } = generatePkcePair()
  assert.ok(verifier.length >= 43)
  const expected = createHash('sha256').update(verifier).digest('base64url')
  assert.equal(challenge, expected)
})

test('encryptRefreshToken round-trip', () => {
  process.env.PLUGIN_TOKEN_ENC_KEY = 'unit-test-plugin-token-key'
  const plain = 'refresh-token-abcdef'
  const enc = encryptRefreshToken(plain)
  assert.notEqual(enc, plain)
  assert.equal(decryptRefreshToken(enc), plain)
})

test('Google auth URL contains PKCE and redirect', () => {
  const url = new URL(
    buildGoogleAuthUrl({
      clientId: 'cid',
      redirectUri: 'https://apim.example.net/api/v1/plugins/google/callback',
      state: 'state123',
      codeChallenge: 'challenge123',
      scopes: ['scope-a'],
    }),
  )
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('code_challenge'), 'challenge123')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://apim.example.net/api/v1/plugins/google/callback')
  assert.equal(url.host, 'accounts.google.com')
})

test('Microsoft auth URL uses common tenant and PKCE', () => {
  const url = new URL(
    buildMicrosoftAuthUrl({
      clientId: 'cid',
      redirectUri: 'https://apim.example.net/api/v1/plugins/microsoft/callback',
      state: 'state123',
      codeChallenge: 'challenge123',
      scopes: ['offline_access', 'Mail.Read'],
    }),
  )
  assert.match(url.pathname, /\/common\/oauth2\/v2\.0\/authorize$/)
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
})