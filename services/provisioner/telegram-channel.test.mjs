import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeTelegramIntoOpenClaw, telegramDeploymentPatch } from './telegram-channel.mjs'

test('mergeTelegramIntoOpenClaw adds tokenFile channel', () => {
  const base = { gateway: { port: 18789 }, agents: { defaults: {} } }
  const out = mergeTelegramIntoOpenClaw(base, { enabled: true })
  assert.equal(out.channels.telegram.enabled, true)
  assert.equal(out.channels.telegram.tokenFile, '/run/secrets/telegram/bot-token')
  assert.equal(out.channels.telegram.dmPolicy, 'pairing')
})

test('mergeTelegramIntoOpenClaw removes telegram when disabled', () => {
  const base = { channels: { telegram: { enabled: true } }, gateway: {} }
  const out = mergeTelegramIntoOpenClaw(base, { enabled: false })
  assert.equal(out.channels, undefined)
})

test('telegramDeploymentPatch mounts secret', () => {
  const p = telegramDeploymentPatch(true)
  assert.equal(p.volumes[0].secret.secretName, 'openclaw-telegram')
  assert.equal(p.volumeMounts[0].mountPath, '/run/secrets/telegram')
})