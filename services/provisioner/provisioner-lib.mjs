import crypto from 'node:crypto'

export const GATEWAY_STARTUP_PROBE = [
  'node',
  '-e',
  "require('http').get('http://127.0.0.1:18789/startupz', r => { let b=''; r.on('data', d => b+=d); r.on('end', () => { try { const j=JSON.parse(b); process.exit(r.statusCode < 400 && (j.ready===true||j.ok===true) ? 0 : 1); } catch { process.exit(1); } }); }).on('error', () => process.exit(1))",
]

export const GATEWAY_LIVENESS_PROBE = [
  'node',
  '-e',
  "require('http').get('http://127.0.0.1:18789/healthz', r => { let b=''; r.on('data', d => b+=d); r.on('end', () => { try { process.exit(r.statusCode < 400 && JSON.parse(b).ok === true ? 0 : 1); } catch { process.exit(1); } }); }).on('error', () => process.exit(1))",
]

export function tenantNamespace(assistantId) {
  return `t-${assistantId.replace(/-/g, '').slice(0, 12)}`
}

export function tenantKeyFromAssistantId(assistantId) {
  return assistantId.replace(/-/g, '').slice(0, 8)
}

export function isValidTenantNamespace(ns) {
  return /^t-[a-f0-9]{12}$/.test(ns)
}

export function modelProxyOpenAiBaseUrl(modelProxyUrl) {
  const root = modelProxyUrl.replace(/\/$/, '')
  return root.endsWith('/v1') ? root : `${root}/v1`
}

export function openclawConfig(tenantKey, modelProxyUrl) {
  const baseUrl = modelProxyOpenAiBaseUrl(modelProxyUrl)
  return {
    gateway: {
      mode: 'local',
      bind: 'lan',
      port: 18789,
      auth: { mode: 'token' },
      controlUi: { enabled: false },
      http: { endpoints: { chatCompletions: { enabled: true } } },
    },
    agents: {
      defaults: { workspace: '~/.openclaw/workspace', model: { primary: 'justup/gpt-4.1-mini' } },
      entries: { default: { name: `JustUp ${tenantKey}`, workspace: '~/.openclaw/workspace' } },
    },
    models: {
      providers: {
        justup: {
          baseUrl,
          api: 'openai-completions',
          // The model proxy authenticates tenants by the X-JustUp-Tenant header and network policy;
          // OpenClaw requires a non-empty apiKey for custom providers.
          apiKey: 'justup-tenant',
          headers: { 'X-JustUp-Tenant': tenantKey },
          models: [{ id: 'gpt-4.1-mini', name: 'gpt-4.1-mini' }],
        },
      },
    },
    plugins: { allow: ['memory-core', 'openai', 'skill-workshop'] },
    cron: { enabled: false },
  }
}

export function newGatewayToken() {
  return crypto.randomBytes(24).toString('hex')
}

/** @param {string} acaSubnetCidr — CAE / API subnet allowed to call OpenClaw via tenant-router ILB */
export function tenantNetworkPolicies(acaSubnetCidr) {
  const denyAll = {
    metadata: { name: 'default-deny' },
    spec: { podSelector: {}, policyTypes: ['Ingress', 'Egress'] },
  }

  const allowDns = {
    metadata: { name: 'allow-dns-out' },
    spec: {
      podSelector: {},
      policyTypes: ['Egress'],
      egress: [
        {
          to: [
            {
              namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
              podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
            },
          ],
          ports: [{ protocol: 'UDP', port: 53 }, { protocol: 'TCP', port: 53 }],
        },
      ],
    },
  }

  const allowModelProxy = {
    metadata: { name: 'allow-model-proxy-out' },
    spec: {
      podSelector: { matchLabels: { app: 'openclaw' } },
      policyTypes: ['Egress'],
      egress: [
        {
          to: [
            {
              namespaceSelector: { matchLabels: { 'justup/role': 'control-plane' } },
              podSelector: { matchLabels: { app: 'model-proxy' } },
            },
          ],
          ports: [{ protocol: 'TCP', port: 8080 }],
        },
      ],
    },
  }

  const ingressRules = [
    {
      from: [{ namespaceSelector: { matchLabels: { 'justup/role': 'control-plane' } } }],
      ports: [{ protocol: 'TCP', port: 18789 }],
    },
  ]
  if (acaSubnetCidr) {
    ingressRules.push({
      from: [{ ipBlock: { cidr: acaSubnetCidr } }],
      ports: [{ protocol: 'TCP', port: 18789 }],
    })
  }

  const fromControl = {
    metadata: { name: 'allow-from-control-plane' },
    spec: {
      podSelector: { matchLabels: { app: 'openclaw' } },
      policyTypes: ['Ingress'],
      ingress: ingressRules,
    },
  }

  return [denyAll, allowDns, allowModelProxy, fromControl]
}

export function buildOpenClawDeployment({ ns, tenantKey, openclawImage }) {
  return {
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
              image: openclawImage,
              command: [
                'sh',
                '-c',
                'mkdir -p /home/node/.openclaw/workspace && chmod 700 /home/node/.openclaw && cp /config/openclaw.json /home/node/.openclaw/ && cp /config/AGENTS.md /home/node/.openclaw/workspace/ && exec node /app/dist/index.js gateway run',
              ],
              ports: [{ name: 'gateway', containerPort: 18789 }],
              env: [
                { name: 'HOME', value: '/home/node' },
                { name: 'OPENCLAW_CONFIG_DIR', value: '/home/node/.openclaw' },
                { name: 'XDG_CACHE_HOME', value: '/home/node/.openclaw/.cache' },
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
              startupProbe: {
                exec: { command: GATEWAY_STARTUP_PROBE },
                periodSeconds: 5,
                timeoutSeconds: 5,
                failureThreshold: 60,
              },
              readinessProbe: {
                exec: { command: GATEWAY_STARTUP_PROBE },
                periodSeconds: 10,
                timeoutSeconds: 5,
              },
              livenessProbe: {
                exec: { command: GATEWAY_LIVENESS_PROBE },
                initialDelaySeconds: 60,
                periodSeconds: 30,
                timeoutSeconds: 10,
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
}