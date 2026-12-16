import crypto from 'node:crypto'
import { Pool } from 'pg'
import * as k8s from '@kubernetes/client-node'

const POLL_MS = Number(process.env.POLL_MS ?? 8000)
const MODEL_PROXY_URL = process.env.MODEL_PROXY_URL ?? 'http://model-proxy.justup-system.svc.cluster.local:8080'
const OPENCLAW_IMAGE = process.env.OPENCLAW_IMAGE ?? 'ghcr.io/openclaw/openclaw:2026.12.10'

const db = new Pool({
  host: process.env.POSTGRES_HOST,
  user: process.env.POSTGRES_USER ?? 'justupadmin',
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB ?? 'justup',
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  ssl: { rejectUnauthorized: true },
})

const kc = new k8s.KubeConfig()
kc.loadFromDefault()
const k8sApi = kc.makeApiClient(k8s.CoreV1Api)
const appsApi = kc.makeApiClient(k8s.AppsV1Api)
const netApi = kc.makeApiClient(k8s.NetworkingV1Api)

function tenantNamespace(assistantId) {
  return `t-${assistantId.replace(/-/g, '').slice(0, 12)}`
}

function openclawConfig(tenantKey) {
  return {
    gateway: { mode: 'local', bind: 'lan', port: 18789, auth: { mode: 'token' }, controlUi: { enabled: false } },
    agents: {
      defaults: { workspace: '~/.openclaw/workspace' },
      entries: { default: { name: `JustUp ${tenantKey}`, workspace: '~/.openclaw/workspace' } },
    },
    models: {
      providers: {
        justup: {
          baseUrl: MODEL_PROXY_URL,
          api: 'openai-completions',
          headers: { 'X-JustUp-Tenant': tenantKey },
        },
      },
      default: 'justup/gpt-4.1-mini',
    },
    plugins: { allow: ['memory-core', 'openai'] },
    cron: { enabled: false },
  }
}

async function applyTenant(assistantId, tenantKey) {
  const ns = tenantNamespace(assistantId)
  const token = crypto.randomBytes(24).toString('hex')
  const cfg = openclawConfig(tenantKey)
  const agentsMd = `# JustUp tenant ${tenantKey}\nAnswer in the user's language. Be concise.\n`

  await k8sApi.createNamespace({ metadata: { name: ns, labels: { 'justup/tenant': tenantKey } } }).catch((e) => {
    if (e.statusCode !== 409) throw e
  })

  await k8sApi.replaceNamespacedSecret(
    'openclaw-secrets',
    ns,
    {
      metadata: { name: 'openclaw-secrets', namespace: ns },
      stringData: { OPENCLAW_GATEWAY_TOKEN: token },
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { force: true },
  ).catch(async () => {
    await k8sApi.createNamespacedSecret(ns, {
      metadata: { name: 'openclaw-secrets', namespace: ns },
      stringData: { OPENCLAW_GATEWAY_TOKEN: token },
    })
  })

  await k8sApi.replaceNamespacedConfigMap(
    'openclaw-config',
    ns,
    {
      metadata: { name: 'openclaw-config', namespace: ns },
      data: {
        'openclaw.json': JSON.stringify(cfg, null, 2),
        'AGENTS.md': agentsMd,
      },
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { force: true },
  ).catch(async () => {
    await k8sApi.createNamespacedConfigMap(ns, {
      metadata: { name: 'openclaw-config', namespace: ns },
      data: {
        'openclaw.json': JSON.stringify(cfg, null, 2),
        'AGENTS.md': agentsMd,
      },
    })
  })

  const deploy = {
    metadata: { name: 'openclaw', namespace: ns, labels: { app: 'openclaw' } },
    spec: {
      replicas: 1,
      strategy: { type: 'Recreate' },
      selector: { matchLabels: { app: 'openclaw' } },
      template: {
        metadata: { labels: { app: 'openclaw', 'justup/tenant': tenantKey } },
        spec: {
          runtimeClassName: 'kata-vm-isolation',
          automountServiceAccountToken: false,
          enableServiceLinks: false,
          nodeSelector: { agentpool: 'tenantkata' },
          securityContext: {
            fsGroup: 1000,
            runAsNonRoot: true,
            seccompProfile: { type: 'RuntimeDefault' },
          },
          containers: [
            {
              name: 'gateway',
              image: OPENCLAW_IMAGE,
              command: [
                'sh',
                '-c',
                'mkdir -p /home/node/.openclaw/workspace && chmod 700 /home/node /home/node/.openclaw && cp /config/openclaw.json /home/node/.openclaw/ && cp /config/AGENTS.md /home/node/.openclaw/workspace/ && exec node /app/dist/index.js gateway run',
              ],
              ports: [{ name: 'gateway', containerPort: 18789 }],
              env: [
                { name: 'HOME', value: '/home/node' },
                { name: 'OPENCLAW_CONFIG_DIR', value: '/home/node/.openclaw' },
                { name: 'NODE_ENV', value: 'production' },
                {
                  name: 'OPENCLAW_GATEWAY_TOKEN',
                  valueFrom: { secretKeyRef: { name: 'openclaw-secrets', key: 'OPENCLAW_GATEWAY_TOKEN' } },
                },
              ],
              resources: {
                requests: { memory: '1Gi', cpu: '250m' },
                limits: { memory: '2Gi', cpu: '1' },
              },
              securityContext: {
                runAsUser: 1000,
                runAsGroup: 1000,
                allowPrivilegeEscalation: false,
                readOnlyRootFilesystem: true,
                capabilities: { drop: ['ALL'] },
              },
              volumeMounts: [
                { name: 'openclaw-home', mountPath: '/home/node' },
                { name: 'config', mountPath: '/config' },
                { name: 'tmp-volume', mountPath: '/tmp' },
              ],
            },
          ],
          volumes: [
            { name: 'openclaw-home', emptyDir: { sizeLimit: '2Gi' } },
            { name: 'config', configMap: { name: 'openclaw-config' } },
            { name: 'tmp-volume', emptyDir: { sizeLimit: '256Mi' } },
          ],
        },
      },
    },
  }

  await appsApi.replaceNamespacedDeployment('openclaw', ns, deploy, undefined, undefined, undefined, undefined, undefined, {
    force: true,
  }).catch(async () => {
    await appsApi.createNamespacedDeployment(ns, deploy)
  })

  await k8sApi.replaceNamespacedService(
    'openclaw',
    ns,
    {
      metadata: { name: 'openclaw', namespace: ns },
      spec: { selector: { app: 'openclaw' }, ports: [{ name: 'gateway', port: 18789, targetPort: 18789 }] },
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { force: true },
  ).catch(async () => {
    await k8sApi.createNamespacedService(ns, {
      metadata: { name: 'openclaw', namespace: ns },
      spec: { selector: { app: 'openclaw' }, ports: [{ name: 'gateway', port: 18789, targetPort: 18789 }] },
    })
  })

  const denyAll = {
    metadata: { name: 'default-deny', namespace: ns },
    spec: { podSelector: {}, policyTypes: ['Ingress', 'Egress'] },
  }
  await netApi.replaceNamespacedNetworkPolicy('default-deny', ns, denyAll).catch(() =>
    netApi.createNamespacedNetworkPolicy(ns, denyAll),
  )

  const fromControl = {
    metadata: { name: 'allow-from-control-plane', namespace: ns },
    spec: {
      podSelector: { matchLabels: { app: 'openclaw' } },
      policyTypes: ['Ingress'],
      ingress: [
        {
          from: [{ namespaceSelector: { matchLabels: { 'justup/role': 'control-plane' } } }],
          ports: [{ protocol: 'TCP', port: 18789 }],
        },
        {
          from: [{ ipBlock: { cidr: '10.0.2.0/23' } }],
          ports: [{ protocol: 'TCP', port: 18789 }],
        },
      ],
    },
  }
  await netApi.replaceNamespacedNetworkPolicy('allow-from-control-plane', ns, fromControl).catch(() =>
    netApi.createNamespacedNetworkPolicy(ns, fromControl),
  )

  return { ns, token }
}

async function waitReady(ns, timeoutMs = 300_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const pods = await k8sApi.listNamespacedPod(ns, undefined, undefined, undefined, undefined, 'app=openclaw')
      const pod = pods.body.items[0]
      if (pod?.status?.phase === 'Running' && pod.status.containerStatuses?.every((c) => c.ready)) {
        return true
      }
    } catch {
      // namespace starting
    }
    await new Promise((r) => setTimeout(r, 5000))
  }
  return false
}

async function tick() {
  const pending = await db.query(
    `SELECT t.assistant_id, a.id
     FROM tenants t
     JOIN assistants a ON a.id = t.assistant_id
     WHERE t.status = 'provisioning'
     LIMIT 3`,
  )
  for (const row of pending.rows) {
    const assistantId = row.assistant_id
    const tenantKey = assistantId.replace(/-/g, '').slice(0, 8)
    try {
      const { ns, token } = await applyTenant(assistantId, tenantKey)
      const ready = await waitReady(ns)
      const encToken = Buffer.from(token).toString('base64')
      await db.query(
        `UPDATE tenants SET status = $2, namespace = $3, gateway_token_enc = $4, router_path = $5, updated_at = now()
         WHERE assistant_id = $1`,
        [assistantId, ready ? 'ready' : 'error', ns, encToken, `/tenant/${ns}`],
      )
      if (ready) {
        await db.query(`UPDATE assistants SET status = 'active' WHERE id = $1`, [assistantId])
      }
      console.log(JSON.stringify({ event: 'provisioned', assistantId, ns, ready }))
    } catch (err) {
      console.error(JSON.stringify({ event: 'provision_error', assistantId, error: String(err) }))
      await db.query(
        `UPDATE tenants SET status = 'error', last_error = $2, updated_at = now() WHERE assistant_id = $1`,
        [assistantId, String(err).slice(0, 500)],
      )
    }
  }
}

console.log('provisioner starting')
while (true) {
  try {
    await tick()
  } catch (err) {
    console.error('tick error', err)
  }
  await new Promise((r) => setTimeout(r, POLL_MS))
}