import { Pool } from 'pg'
import * as k8s from '@kubernetes/client-node'
import { resolveBotTokenFromConfig } from './channel-secrets.mjs'
import {
  buildOpenClawDeployment,
  isValidTenantNamespace,
  newGatewayToken,
  openclawConfig,
  tenantKeyFromAssistantId,
  tenantNamespace,
  tenantNetworkPolicies,
} from './provisioner-lib.mjs'
import { applyTelegramEgress, syncTelegramChannel } from './telegram-channel.mjs'
import {
  applyTenantRouterBrokerEgress,
  applyWebBrowsingEgress,
  mergePluginsIntoOpenClaw,
  syncPluginsIntoTenant,
} from './plugins-channel.mjs'

const POLL_MS = Number(process.env.POLL_MS ?? 8000)
const MODEL_PROXY_URL = process.env.MODEL_PROXY_URL ?? 'http://model-proxy.justup-system.svc.cluster.local:8080'
const OPENCLAW_IMAGE = process.env.OPENCLAW_IMAGE ?? 'ghcr.io/openclaw/openclaw:2026.12.10'
const ACA_SUBNET_CIDR = process.env.ACA_SUBNET_CIDR ?? '10.0.2.0/23'
const GATEWAY_WAIT_MS = Number(process.env.GATEWAY_WAIT_MS ?? 300_000)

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

function apiStatusCode(e) {
  return e?.statusCode ?? e?.code ?? e?.response?.statusCode ?? e?.response?.status
}

async function replaceOrCreate(_kind, fn, createFn) {
  try {
    await fn()
  } catch (e) {
    if (apiStatusCode(e) === 404) await createFn()
    else throw e
  }
}

async function applyNetworkPolicies(ns) {
  for (const policy of tenantNetworkPolicies(ACA_SUBNET_CIDR)) {
    const name = policy.metadata.name
    const body = { ...policy, metadata: { ...policy.metadata, namespace: ns } }
    await replaceOrCreate(
      'netpol',
      () => netApi.replaceNamespacedNetworkPolicy({ name, namespace: ns, body }),
      () => netApi.createNamespacedNetworkPolicy({ namespace: ns, body }),
    )
  }
}

async function applyTenant(assistantId, tenantKey) {
  const ns = tenantNamespace(assistantId)
  const token = newGatewayToken()
  const cfg = openclawConfig(tenantKey, MODEL_PROXY_URL)
  const agentsMd = `# JustUp tenant ${tenantKey}\nAnswer in the user's language. Be concise.\n`

  await k8sApi
    .createNamespace({ body: { metadata: { name: ns, labels: { 'justup/tenant': tenantKey } } } })
    .catch((e) => {
      if (apiStatusCode(e) !== 409) throw e
    })

  const secretBody = {
    metadata: { name: 'openclaw-secrets', namespace: ns },
    stringData: { OPENCLAW_GATEWAY_TOKEN: token },
  }
  await replaceOrCreate(
    'secret',
    () => k8sApi.replaceNamespacedSecret({ name: 'openclaw-secrets', namespace: ns, body: secretBody }),
    () => k8sApi.createNamespacedSecret({ namespace: ns, body: secretBody }),
  )

  const cmBody = {
    metadata: { name: 'openclaw-config', namespace: ns },
    data: {
      'openclaw.json': JSON.stringify(cfg, null, 2),
      'AGENTS.md': agentsMd,
    },
  }
  await replaceOrCreate(
    'configmap',
    () => k8sApi.replaceNamespacedConfigMap({ name: 'openclaw-config', namespace: ns, body: cmBody }),
    () => k8sApi.createNamespacedConfigMap({ namespace: ns, body: cmBody }),
  )

  const deploy = buildOpenClawDeployment({ ns, tenantKey, openclawImage: OPENCLAW_IMAGE })
  await replaceOrCreate(
    'deployment',
    () => appsApi.replaceNamespacedDeployment({ name: 'openclaw', namespace: ns, body: deploy }),
    () => appsApi.createNamespacedDeployment({ namespace: ns, body: deploy }),
  )

  const svc = {
    metadata: { name: 'openclaw', namespace: ns },
    spec: { selector: { app: 'openclaw' }, ports: [{ name: 'gateway', port: 18789, targetPort: 18789 }] },
  }
  await replaceOrCreate(
    'service',
    () => k8sApi.replaceNamespacedService({ name: 'openclaw', namespace: ns, body: svc }),
    () => k8sApi.createNamespacedService({ namespace: ns, body: svc }),
  )

  await applyNetworkPolicies(ns)
  await applyTelegramEgress(netApi, ns)

  return { ns, token }
}

async function waitGatewayHealthy(ns, token, timeoutMs = GATEWAY_WAIT_MS) {
  const url = `http://openclaw.${ns}.svc.cluster.local:18789/startupz`
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) {
        const j = await res.json()
        if (j.ready === true || j.ok === true) return { ok: true, ms: Date.now() - start }
      }
    } catch {
      // gateway still starting
    }
    await new Promise((r) => setTimeout(r, 5000))
  }
  return { ok: false, ms: Date.now() - start }
}

async function deleteTenantNamespace(ns) {
  if (!isValidTenantNamespace(ns)) {
    throw new Error(`refusing to delete invalid namespace ${ns}`)
  }
  try {
    await k8sApi.deleteNamespace({ name: ns })
  } catch (e) {
    if (apiStatusCode(e) !== 404) throw e
  }
}

async function namespaceGone(ns, timeoutMs = 180_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      await k8sApi.readNamespace({ name: ns })
    } catch (e) {
      if (apiStatusCode(e) === 404) return true
      throw e
    }
    await new Promise((r) => setTimeout(r, 5000))
  }
  return false
}

async function loadPluginFlags(assistantId, userId) {
  const web = await db.query(
    `SELECT enabled FROM assistant_plugin_settings WHERE assistant_id = $1 AND plugin_key = 'web_browsing'`,
    [assistantId],
  )
  const webBrowsing = web.rows[0]?.enabled === true
  const oauth = await db.query(
    `SELECT provider FROM user_plugin_connections WHERE user_id = $1 AND status = 'connected' AND provider IN ('google', 'microsoft')`,
    [userId],
  )
  const providers = new Set(oauth.rows.map((r) => r.provider))
  return {
    webBrowsing,
    google: providers.has('google'),
    microsoft: providers.has('microsoft'),
  }
}

async function syncPluginsTick() {
  const stale = await db.query(
    `SELECT t.assistant_id, t.namespace, a.user_id, t.plugins_synced_at, t.updated_at
     FROM tenants t
     JOIN assistants a ON a.id = t.assistant_id
     WHERE t.status = 'ready' AND t.namespace IS NOT NULL
       AND (
         t.plugins_synced_at IS NULL
         OR t.updated_at > t.plugins_synced_at
         OR EXISTS (
           SELECT 1 FROM assistant_plugin_settings s
           WHERE s.assistant_id = t.assistant_id AND s.updated_at > COALESCE(t.plugins_synced_at, '1970-01-01'::timestamptz)
         )
         OR EXISTS (
           SELECT 1 FROM user_plugin_connections u
           WHERE u.user_id = a.user_id AND u.updated_at > COALESCE(t.plugins_synced_at, '1970-01-01'::timestamptz)
         )
       )
     LIMIT 5`,
  )
  for (const row of stale.rows) {
    const { assistant_id: assistantId, namespace: ns, user_id: userId } = row
    const tenantKey = tenantKeyFromAssistantId(assistantId)
    try {
      const flags = await loadPluginFlags(assistantId, userId)
      const base = openclawConfig(tenantKey, MODEL_PROXY_URL)
      if (flags.webBrowsing || flags.google || flags.microsoft) {
        await applyWebBrowsingEgress(netApi, ns)
      }
      if (flags.google || flags.microsoft) {
        await applyTenantRouterBrokerEgress(netApi, ns)
      }
      await syncPluginsIntoTenant({ k8sApi, ns, baseOpenClaw: base, flags })
      await db.query(`UPDATE tenants SET plugins_synced_at = now(), updated_at = now() WHERE assistant_id = $1`, [
        assistantId,
      ])
      console.log(JSON.stringify({ event: 'plugins_synced', assistantId, ns, flags }))
    } catch (err) {
      console.error(JSON.stringify({ event: 'plugins_sync_error', assistantId, error: String(err) }))
    }
  }
}

async function syncChannelTick() {
  const stale = await db.query(
    `SELECT t.assistant_id, t.namespace, c.config, c.updated_at, a.user_id
     FROM tenants t
     JOIN assistants a ON a.id = t.assistant_id
     JOIN channels c ON c.assistant_id = t.assistant_id AND c.type = 'telegram' AND c.enabled = true
     WHERE t.status = 'ready' AND t.namespace IS NOT NULL
       AND (t.channels_synced_at IS NULL OR c.updated_at > t.channels_synced_at)
     LIMIT 5`,
  )
  for (const row of stale.rows) {
    const assistantId = row.assistant_id
    const ns = row.namespace
    const tenantKey = assistantId.replace(/-/g, '').slice(0, 8)
    try {
      const botToken = await resolveBotTokenFromConfig(row.config)
      if (row.config?.demo) {
        await db.query(
          `UPDATE tenants SET channels_synced_at = now(), updated_at = now() WHERE assistant_id = $1`,
          [assistantId],
        )
        continue
      }
      const flags = await loadPluginFlags(assistantId, row.user_id)
      let base = openclawConfig(tenantKey, MODEL_PROXY_URL)
      base = mergePluginsIntoOpenClaw(base, { ...flags, namespace: ns })
      await syncTelegramChannel({ k8sApi, appsApi, ns, baseOpenClaw: base, botToken })
      await db.query(
        `UPDATE channels SET config = jsonb_set(COALESCE(config, '{}'::jsonb), '{syncState}', '"synced"'::jsonb)
         WHERE assistant_id = $1 AND type = 'telegram'`,
        [assistantId],
      )
      await db.query(
        `UPDATE tenants SET channels_synced_at = now(), updated_at = now() WHERE assistant_id = $1`,
        [assistantId],
      )
      console.log(JSON.stringify({ event: 'telegram_synced', assistantId, ns, enabled: Boolean(botToken) }))
    } catch (err) {
      console.error(JSON.stringify({ event: 'telegram_sync_error', assistantId, error: String(err) }))
      await db.query(
        `UPDATE channels SET config = jsonb_set(
           jsonb_set(COALESCE(config, '{}'::jsonb), '{syncState}', '"error"'::jsonb),
           '{syncError}', to_jsonb($2::text)
         )
         WHERE assistant_id = $1 AND type = 'telegram'`,
        [assistantId, String(err).slice(0, 400)],
      )
    }
  }

  const disabled = await db.query(
    `SELECT t.assistant_id, t.namespace, c.updated_at
     FROM tenants t
     JOIN channels c ON c.assistant_id = t.assistant_id AND c.type = 'telegram' AND c.enabled = false
     WHERE t.status = 'ready' AND t.namespace IS NOT NULL
       AND (t.channels_synced_at IS NULL OR c.updated_at > t.channels_synced_at)
     LIMIT 5`,
  )
  for (const row of disabled.rows) {
    const assistantId = row.assistant_id
    const ns = row.namespace
    const tenantKey = assistantId.replace(/-/g, '').slice(0, 8)
    try {
      const base = openclawConfig(tenantKey, MODEL_PROXY_URL)
      await syncTelegramChannel({ k8sApi, appsApi, ns, baseOpenClaw: base, botToken: null })
      await db.query(`UPDATE tenants SET channels_synced_at = now(), updated_at = now() WHERE assistant_id = $1`, [
        assistantId,
      ])
      console.log(JSON.stringify({ event: 'telegram_removed', assistantId, ns }))
    } catch (err) {
      console.error(JSON.stringify({ event: 'telegram_remove_error', assistantId, error: String(err) }))
    }
  }
}

async function provisionTick() {
  const pending = await db.query(
    `SELECT t.assistant_id, a.id
     FROM tenants t
     JOIN assistants a ON a.id = t.assistant_id
     WHERE t.status = 'provisioning'
     LIMIT 3`,
  )
  for (const row of pending.rows) {
    const assistantId = row.assistant_id
    const tenantKey = tenantKeyFromAssistantId(assistantId)
    const t0 = Date.now()
    try {
      const { ns, token } = await applyTenant(assistantId, tenantKey)
      const health = await waitGatewayHealthy(ns, token)
      const encToken = Buffer.from(token).toString('base64')
      const status = health.ok ? 'ready' : 'error'
      await db.query(
        `UPDATE tenants SET status = $2, namespace = $3, gateway_token_enc = $4, router_path = $5,
         last_error = $6, updated_at = now()
         WHERE assistant_id = $1`,
        [
          assistantId,
          status,
          ns,
          encToken,
          `/tenant/${ns}`,
          health.ok ? null : `gateway not healthy within ${health.ms}ms`,
        ],
      )
      if (health.ok) {
        await db.query(`UPDATE assistants SET status = 'active' WHERE id = $1`, [assistantId])
      }
      console.log(
        JSON.stringify({
          event: 'provisioned',
          assistantId,
          ns,
          ready: health.ok,
          gatewayMs: health.ms,
          totalMs: Date.now() - t0,
        }),
      )
    } catch (err) {
      console.error(JSON.stringify({ event: 'provision_error', assistantId, error: String(err) }))
      await db.query(
        `UPDATE tenants SET status = 'error', last_error = $2, updated_at = now() WHERE assistant_id = $1`,
        [assistantId, String(err).slice(0, 500)],
      )
    }
  }
}

async function deprovisionTick() {
  const rows = await db.query(
    `SELECT t.assistant_id, t.namespace, a.user_id
     FROM tenants t
     JOIN assistants a ON a.id = t.assistant_id
     WHERE t.status = 'deleting'
     LIMIT 3`,
  )
  for (const row of rows.rows) {
    const { assistant_id: assistantId, namespace: ns } = row
    const t0 = Date.now()
    try {
      if (ns) await deleteTenantNamespace(ns)
      if (ns) {
        const gone = await namespaceGone(ns)
        if (!gone) {
          console.log(JSON.stringify({ event: 'deprovision_waiting', assistantId, ns }))
          continue
        }
      }
      await db.query(`DELETE FROM assistants WHERE id = $1`, [assistantId])
      console.log(
        JSON.stringify({ event: 'deprovisioned', assistantId, ns, totalMs: Date.now() - t0 }),
      )
    } catch (err) {
      console.error(JSON.stringify({ event: 'deprovision_error', assistantId, error: String(err) }))
      await db.query(
        `UPDATE tenants SET last_error = $2, updated_at = now() WHERE assistant_id = $1`,
        [assistantId, String(err).slice(0, 500)],
      )
    }
  }
}

async function tick() {
  await provisionTick()
  await deprovisionTick()
}

console.log(
  JSON.stringify({
    event: 'provisioner_start',
    modelProxy: MODEL_PROXY_URL,
    image: OPENCLAW_IMAGE,
    acaSubnet: ACA_SUBNET_CIDR,
  }),
)
while (true) {
  try {
    await tick()
    await syncChannelTick()
    await syncPluginsTick()
  } catch (err) {
    console.error('tick error', err)
  }
  await new Promise((r) => setTimeout(r, POLL_MS))
}