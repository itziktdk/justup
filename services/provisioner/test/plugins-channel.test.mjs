import assert from 'node:assert/strict'
import test from 'node:test'
import { mergePluginsIntoOpenClaw, brokerBaseUrl } from '../plugins-channel.mjs'
import { openclawConfig } from '../provisioner-lib.mjs'

test('mergePluginsIntoOpenClaw enables web_fetch without unknown plugins', () => {
  const base = openclawConfig('abcd1234', 'http://model-proxy:8080/v1')
  const merged = mergePluginsIntoOpenClaw(base, {
    webBrowsing: true,
    google: false,
    microsoft: false,
    namespace: 't-abcdef123456',
  })
  assert.equal(merged.plugins.allow.includes('memory-core'), true)
  assert.equal(merged.tools?.web?.fetch?.enabled, true)
  assert.ok(merged.tools?.alsoAllow?.includes('web_fetch'))
})

test('brokerBaseUrl points at tenant-router', () => {
  const url = brokerBaseUrl('t-abcdef123456')
  assert.match(url, /tenant-router.*\/tenant\/t-abcdef123456\/broker$/)
})