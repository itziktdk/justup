import { writeFileSync } from 'node:fs'
import {
  buildOpenClawDeployment,
  openclawConfig,
  tenantKeyFromAssistantId,
  tenantNamespace,
  tenantNetworkPolicies,
} from '../services/provisioner/provisioner-lib.mjs'

const assistantId = process.env.ASSISTANT_ID ?? '00000000-0000-4000-8000-000000000001'
const modelProxyUrl = process.env.MODEL_PROXY_URL ?? 'http://model-proxy.justup-system.svc.cluster.local:8080'
const openclawImage = process.env.OPENCLAW_IMAGE ?? 'ghcr.io/openclaw/openclaw:2026.12.10'
const ns = tenantNamespace(assistantId)
const key = tenantKeyFromAssistantId(assistantId)
const dep = buildOpenClawDeployment({ ns, tenantKey: key, openclawImage })

const docs = [
  { apiVersion: 'v1', kind: 'Namespace', metadata: { name: ns, labels: { 'justup/tenant': key } } },
  {
    apiVersion: 'v1',
    kind: 'Secret',
    metadata: { name: 'openclaw-secrets', namespace: ns },
    stringData: { OPENCLAW_GATEWAY_TOKEN: 'test-token' },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'openclaw-config', namespace: ns },
    data: {
      'openclaw.json': JSON.stringify(openclawConfig(key, modelProxyUrl), null, 2),
      'AGENTS.md': '# test tenant\n',
    },
  },
  { apiVersion: 'apps/v1', kind: 'Deployment', ...dep },
  {
    apiVersion: 'v1',
    kind: 'Service',
    metadata: { name: 'openclaw', namespace: ns },
    spec: { selector: { app: 'openclaw' }, ports: [{ port: 18789, targetPort: 18789 }] },
  },
  ...tenantNetworkPolicies(process.env.ACA_SUBNET_CIDR ?? '10.0.2.0/23').map((p) => ({
    apiVersion: 'networking.k8s.io/v1',
    kind: 'NetworkPolicy',
    ...p,
    metadata: { ...p.metadata, namespace: ns },
  })),
]

writeFileSync(1, docs.map((d) => `---\n${JSON.stringify(d)}`).join('\n'))