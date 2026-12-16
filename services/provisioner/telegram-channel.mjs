/**
 * OpenClaw Telegram channel wiring for a tenant namespace.
 * Kept isolated so parallel changes to provisioner/index.mjs merge cleanly.
 */

const TELEGRAM_TOKEN_MOUNT = '/run/secrets/telegram'
const TELEGRAM_TOKEN_FILE = `${TELEGRAM_TOKEN_MOUNT}/bot-token`

/** @param {Record<string, unknown>} base */
export function mergeTelegramIntoOpenClaw(base, { enabled }) {
  const next = structuredClone(base)
  if (!enabled) {
    if (next.channels?.telegram) {
      delete next.channels.telegram
    }
    if (next.channels && Object.keys(next.channels).length === 0) {
      delete next.channels
    }
    return next
  }
  next.channels = next.channels ?? {}
  next.channels.telegram = {
    enabled: true,
    tokenFile: TELEGRAM_TOKEN_FILE,
    dmPolicy: 'pairing',
    groups: { '*': { requireMention: true } },
  }
  return next
}

export function telegramDeploymentPatch(enabled) {
  if (!enabled) {
    return { volumes: [], volumeMounts: [], env: [] }
  }
  return {
    volumes: [{ name: 'telegram-token', secret: { secretName: 'openclaw-telegram' } }],
    volumeMounts: [{ name: 'telegram-token', mountPath: TELEGRAM_TOKEN_MOUNT, readOnly: true }],
    env: [],
  }
}

export async function applyTelegramEgress(netApi, ns) {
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
  await netApi.replaceNamespacedNetworkPolicy('allow-dns-https-out', ns, egress).catch(() =>
    netApi.createNamespacedNetworkPolicy(ns, egress),
  )
}

/**
 * Sync Telegram token + OpenClaw config into an existing tenant.
 * @param {object} deps
 * @param {import('@kubernetes/client-node').CoreV1Api} deps.k8sApi
 * @param {import('@kubernetes/client-node').AppsV1Api} deps.appsApi
 * @param {string} deps.ns
 * @param {Record<string, unknown>} deps.baseOpenClaw
 * @param {string | null} deps.botToken
 */
export async function syncTelegramChannel({ k8sApi, appsApi, ns, baseOpenClaw, botToken }) {
  const enabled = Boolean(botToken)

  if (enabled) {
    await k8sApi.replaceNamespacedSecret(
      'openclaw-telegram',
      ns,
      {
        metadata: { name: 'openclaw-telegram', namespace: ns },
        stringData: { 'bot-token': botToken },
      },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { force: true },
    ).catch(async () => {
      await k8sApi.createNamespacedSecret(ns, {
        metadata: { name: 'openclaw-telegram', namespace: ns },
        stringData: { 'bot-token': botToken },
      })
    })
  } else {
    await k8sApi.deleteNamespacedSecret('openclaw-telegram', ns).catch(() => undefined)
  }

  const merged = mergeTelegramIntoOpenClaw(baseOpenClaw, { enabled })
  const agentsMd =
    (await k8sApi
      .readNamespacedConfigMap('openclaw-config', ns)
      .then((r) => r.body.data?.['AGENTS.md'])
      .catch(() => null)) ?? `# JustUp tenant\n`

  await k8sApi.replaceNamespacedConfigMap(
    'openclaw-config',
    ns,
    {
      metadata: { name: 'openclaw-config', namespace: ns },
      data: {
        'openclaw.json': JSON.stringify(merged, null, 2),
        'AGENTS.md': agentsMd,
      },
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { force: true },
  )

  const deployRes = await appsApi.readNamespacedDeployment('openclaw', ns)
  const deploy = deployRes.body
  const container = deploy.spec?.template?.spec?.containers?.find((c) => c.name === 'gateway')
  if (!container) throw new Error('openclaw gateway container missing')

  const tgPatch = telegramDeploymentPatch(enabled)
  const spec = deploy.spec.template.spec
  const volumes = (spec.volumes ?? []).filter((v) => v.name !== 'telegram-token')
  const mounts = (container.volumeMounts ?? []).filter((m) => m.name !== 'telegram-token')
  if (enabled) {
    volumes.push(...tgPatch.volumes)
    mounts.push(...tgPatch.volumeMounts)
  }
  spec.volumes = volumes
  container.volumeMounts = mounts

  const stamp = String(Date.now())
  deploy.spec.template.metadata = deploy.spec.template.metadata ?? {}
  deploy.spec.template.metadata.annotations = {
    ...(deploy.spec.template.metadata.annotations ?? {}),
    'justup.ai/telegram-sync': stamp,
  }

  const startupCmd = enabled
    ? 'mkdir -p /home/node/.openclaw/workspace && chmod 700 /home/node /home/node/.openclaw && cp /config/openclaw.json /home/node/.openclaw/ && cp /config/AGENTS.md /home/node/.openclaw/workspace/ && exec node /app/dist/index.js gateway run'
    : 'mkdir -p /home/node/.openclaw/workspace && chmod 700 /home/node /home/node/.openclaw && cp /config/openclaw.json /home/node/.openclaw/ && cp /config/AGENTS.md /home/node/.openclaw/workspace/ && exec node /app/dist/index.js gateway run'

  container.command = ['sh', '-c', startupCmd]

  await appsApi.replaceNamespacedDeployment('openclaw', ns, deploy)
  return { enabled, stamp }
}