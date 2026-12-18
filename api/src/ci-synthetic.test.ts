import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isSyntheticCiEmail } from './ci-synthetic.js'

describe('isSyntheticCiEmail', () => {
  it('accepts deploy smoke and E2E addresses only', () => {
    assert.equal(isSyntheticCiEmail('smoke-signup+1700000000@justup.ai.test'), true)
    assert.equal(isSyntheticCiEmail('e2e+1700000000@justup.ai.test'), true)
    assert.equal(isSyntheticCiEmail('s1+1700000000@justup.ai.test'), true)
    assert.equal(isSyntheticCiEmail('ci-tenant-1700000000@justup.test'), true)
    assert.equal(isSyntheticCiEmail('e2e-1700000000@justup.test'), true)
  })

  it('rejects real-looking or malformed emails', () => {
    assert.equal(isSyntheticCiEmail('user@justup.ai'), false)
    assert.equal(isSyntheticCiEmail('smoke-signup@evil.test'), false)
    assert.equal(isSyntheticCiEmail('admin@justup.ai.test'), false)
    assert.equal(isSyntheticCiEmail(''), false)
  })
})