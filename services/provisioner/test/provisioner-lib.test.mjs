import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isValidTenantNamespace,
  modelProxyOpenAiBaseUrl,
  openclawConfig,
  tenantKeyFromAssistantId,
  tenantNamespace,
  tenantNetworkPolicies,
} from '../provisioner-lib.mjs'

test('tenantNamespace derives stable short id', () => {
  const id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
  assert.equal(tenantNamespace(id), 't-a1b2c3d4e5f6')
  assert.equal(tenantKeyFromAssistantId(id), 'a1b2c3d4')
})

test('modelProxyOpenAiBaseUrl appends /v1', () => {
  assert.equal(
    modelProxyOpenAiBaseUrl('http://model-proxy.justup-system.svc.cluster.local:8080'),
    'http://model-proxy.justup-system.svc.cluster.local:8080/v1',
  )
})

test('openclawConfig points at model-proxy with tenant header', () => {
  const cfg = openclawConfig('abc12345', 'http://model-proxy.justup-system.svc.cluster.local:8080')
  assert.equal(cfg.agents.defaults.model.primary, 'justup/gpt-4.1-mini')
  assert.equal(cfg.agents.entries.default.name, 'JustUp abc12345')
  assert.equal(cfg.models.providers.justup.models[0].id, 'gpt-4.1-mini')
  assert.equal(cfg.gateway.http.endpoints.chatCompletions.enabled, true)
  assert.equal(cfg.models.providers.justup.baseUrl, 'http://model-proxy.justup-system.svc.cluster.local:8080/v1')
  assert.equal(cfg.models.providers.justup.headers['X-JustUp-Tenant'], 'abc12345')
})

test('tenant network policies include dns and model-proxy egress', () => {
  const names = tenantNetworkPolicies('10.0.2.0/23').map((p) => p.metadata.name)
  assert.deepEqual(names, ['default-deny', 'allow-dns-out', 'allow-model-proxy-out', 'allow-from-control-plane'])
})

test('isValidTenantNamespace rejects unsafe names', () => {
  assert.equal(isValidTenantNamespace('t-a1b2c3d4e5f6'), true)
  assert.equal(isValidTenantNamespace('default'), false)
})