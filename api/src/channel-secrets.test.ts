import assert from 'node:assert/strict'
import test from 'node:test'
import { decryptStoredToken } from './channel-secrets.js'
import { encryptSecret } from './crypto.js'

test('decryptStoredToken round-trips local encryption', () => {
  process.env.SESSION_SECRET = 'test-session'
  const enc = encryptSecret('7123456789:AAHsecret')
  const plain = decryptStoredToken({}, enc)
  assert.equal(plain, '7123456789:AAHsecret')
})