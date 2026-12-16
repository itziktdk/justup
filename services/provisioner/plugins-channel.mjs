/**
 * OpenClaw plugin / web / integration wiring for tenant namespaces.
 */

const TENANT_ROUTER_HOST =
  process.env.TENANT_ROUTER_HOST ?? 'tenant-router.justup-system.svc.cluster.local'

export function brokerBaseUrl(namespace) {
  return `http://${TENANT_ROUTER_HOST}:8080/tenant/${namespace}/broker`
}

/**
 * @param {Record<string, unknown>} base openclaw.json object
 * @param {{ webBrowsing?: boolean, google?: boolean, microsoft?: boolean, namespace: string }} opts
 */
export function mergePluginsIntoOpenClaw(base, opts) {
  const next = structuredClone(base)
  const broker = brokerBaseUrl(opts.namespace)

  if (opts.webBrowsing) {
    next.tools = {
      ...(next.tools ?? {}),
      web: {
        fetch: { enabled: true },
        search: { enabled: false },
      },
      alsoAllow: uniqueStrings([
        ...((next.tools?.alsoAllow instanceof Array) ? next.tools.alsoAllow : []),
        'web_fetch',
        'group:web',
      ]),
    }
  }

  const integrationLines = []
  if (opts.google) {
    integrationLines.push(
      `- Google (Gmail, Calendar, Drive): קריאות HTTP ל־\`${broker}/google/...\`. שליחת דוא״ל רק אחרי שהמשתמש אישר במפורש, עם כותרת \`X-JustUp-User-Confirmed: true\`.`,
    )
  }
  if (opts.microsoft) {
    integrationLines.push(
      `- Microsoft 365 (Outlook, Calendar, OneDrive): קריאות HTTP ל־\`${broker}/microsoft/...\`. שליחת דוא״ל רק אחרי אישור מפורש, עם כותרת \`X-JustUp-User-Confirmed: true\`.`,
    )
  }
  if (integrationLines.length) {
    next.agents = next.agents ?? {}
    next.agents.defaults = next.agents.defaults ?? {}
    next.agents.defaults.extraSystemPrompt = [
      'JustUp מחברת אינטגרציות דרך מתווך מאובטח:',
      ...integrationLines,
      'נתיבים: GET mail/messages, GET calendar/events, POST calendar/events, POST mail/send (מאושר בלבד), GET drive/search.',
    ].join('\n')
  }

  return next
}

function uniqueStrings(values) {
  return [...new Set(values.filter((v) => typeof v === 'string' && v.length > 0))]
}

export function pluginsAgentsMarkdown(tenantKey, { webBrowsing, google, microsoft, broker }) {
  const parts = [`# JustUp tenant ${tenantKey}`, "Answer in the user's language. Be concise."]
  if (webBrowsing) {
    parts.push(
      '',
      '## גלישה ברשת',
      'יש לך כלי web_fetch לקריאת כתובות HTTPS ציבוריות. אל תנסה לגשת לרשת פנימית או לכתובות מקומיות.',
    )
  }
  if (google || microsoft) {
    parts.push(
      '',
      '## אינטגרציות חשבון',
      `מתווך (broker): ${broker}`,
      'לפני שליחת דוא״ל — הצג טיוטה וקבל אישור בעברית מהמשתמש. רק אז שלח בקשת POST עם כותרת X-JustUp-User-Confirmed: true.',
    )
  }
  return `${parts.join('\n')}\n`
}

export async function applyWebBrowsingEgress(netApi, ns) {
  const egress = {
    metadata: { name: 'allow-dns-https-out', namespace: ns },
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
        {
          to: [
            {
              ipBlock: {
                cidr: '0.0.0.0/0',
                except: [
                  '10.0.0.0/8',
                  '172.16.0.0/12',
                  '192.168.0.0/16',
                  '169.254.0.0/16',
                  '168.63.129.16/32',
                ],
              },
            },
          ],
          ports: [{ protocol: 'TCP', port: 443 }],
        },
      ],
    },
  }
  await netApi
    .replaceNamespacedNetworkPolicy({ name: 'allow-dns-https-out', namespace: ns, body: egress })
    .catch(() => netApi.createNamespacedNetworkPolicy({ namespace: ns, body: egress }))
}

export async function applyTenantRouterBrokerEgress(netApi, ns) {
  const policy = {
    metadata: { name: 'allow-tenant-router-broker-out', namespace: ns },
    spec: {
      podSelector: { matchLabels: { app: 'openclaw' } },
      policyTypes: ['Egress'],
      egress: [
        {
          to: [
            {
              namespaceSelector: { matchLabels: { 'justup/role': 'control-plane' } },
              podSelector: { matchLabels: { app: 'tenant-router' } },
            },
          ],
          ports: [{ protocol: 'TCP', port: 8080 }],
        },
      ],
    },
  }
  await netApi
    .replaceNamespacedNetworkPolicy({ name: 'allow-tenant-router-broker-out', namespace: ns, body: policy })
    .catch(() => netApi.createNamespacedNetworkPolicy({ namespace: ns, body: policy }))
}

/**
 * @param {object} deps
 * @param {import('@kubernetes/client-node').CoreV1Api} deps.k8sApi
 * @param {string} deps.ns
 * @param {Record<string, unknown>} deps.baseOpenClaw
 * @param {{ webBrowsing: boolean, google: boolean, microsoft: boolean }} deps.flags
 */
export async function syncPluginsIntoTenant({ k8sApi, ns, baseOpenClaw, flags }) {
  const existingJson = await k8sApi
    .readNamespacedConfigMap({ name: 'openclaw-config', namespace: ns })
    .then((cm) => {
      const raw = cm.data?.['openclaw.json']
      if (!raw) return null
      try {
        return JSON.parse(raw)
      } catch {
        return null
      }
    })
    .catch(() => null)

  let merged = mergePluginsIntoOpenClaw(baseOpenClaw, {
    ...flags,
    namespace: ns,
  })
  if (existingJson?.channels) {
    merged.channels = existingJson.channels
  }
  const tenantKey = ns.replace(/^t-/, '').slice(0, 8)
  const broker = brokerBaseUrl(ns)
  const agentsMd = pluginsAgentsMarkdown(tenantKey, { ...flags, broker })

  await k8sApi.replaceNamespacedConfigMap({
    name: 'openclaw-config',
    namespace: ns,
    body: {
      metadata: { name: 'openclaw-config', namespace: ns },
      data: {
        'openclaw.json': JSON.stringify(merged, null, 2),
        'AGENTS.md': agentsMd,
      },
    },
  })
}