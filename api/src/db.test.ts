import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { postgresSsl } from './db.js'

describe('postgresSsl', () => {
  it('requires TLS with system CA verification (Azure Flexible Server)', () => {
    assert.deepEqual(postgresSsl(), { rejectUnauthorized: true })
  })
})