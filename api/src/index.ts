import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { DefaultAzureCredential } from '@azure/identity'
import appInsights from 'applicationinsights'
import { registerAuthRoutes } from './auth.js'
import { registerAssistantRoutes } from './assistants.js'
import { dbEnabled, migrate, pingDatabase } from './db.js'
import { registerMessageRoutes } from './messages.js'
import { registerTenantChatRoutes } from './tenant-chat.js'
import { registerChannelRoutes } from './channels.js'
import { registerPluginRoutes } from './plugins.js'
import { registerCiCleanupRoutes } from './ci-cleanup.js'

const API_VERSION = '1.0.0'
const BUILD_SHA = process.env.GITHUB_SHA?.slice(0, 7) ?? 'local'

const connectionString = process.env.APPLICATIONINSIGHTS_CONNECTION_STRING
if (connectionString) {
  appInsights.setup(connectionString).setAutoCollectConsole(true).start()
}

const openAiEndpoint = process.env.AZURE_OPENAI_ENDPOINT
const deployment = process.env.AZURE_OPENAI_DEPLOYMENT ?? 'gpt-4.1-mini'
const apiVersion = process.env.AZURE_OPENAI_API_VERSION ?? '2024-10-21'

const credential = new DefaultAzureCredential()

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

const root = new Hono()
const api = new Hono()

api.use(
  '/*',
  cors({
    origin: (origin) => origin ?? '*',
    credentials: true,
  }),
)

async function healthPayload() {
  const time = new Date().toISOString()
  if (!dbEnabled) {
    return { status: 'ok', service: 'justup-api', time, database: false, dbConnected: false }
  }
  try {
    await pingDatabase()
    return { status: 'ok', service: 'justup-api', time, database: true, dbConnected: true }
  } catch (error) {
    console.error('health db ping failed', error)
    return { status: 'degraded', service: 'justup-api', time, database: true, dbConnected: false }
  }
}

async function healthJson(c: { json: (body: unknown, status?: number) => Response }) {
  const payload = await healthPayload()
  if (dbEnabled && payload.dbConnected === false) {
    return c.json(payload, 503)
  }
  return c.json(payload)
}

/** ACA/Kubernetes probes — 200 when process is listening (DB checked at startup via migrate()). */
root.get('/healthz', (c) =>
  c.json({ status: 'ok', service: 'justup-api', time: new Date().toISOString() }),
)

root.get('/health', (c) => healthJson(c))
api.get('/v1/health', (c) => healthJson(c))

api.get('/v1/version', (c) =>
  c.json({
    api: API_VERSION,
    build: BUILD_SHA,
    deployment,
    openAiConfigured: Boolean(openAiEndpoint),
    accountsEnabled: dbEnabled,
  }),
)

registerAuthRoutes(api)
registerAssistantRoutes(api)
registerMessageRoutes(api)
registerTenantChatRoutes(api)
registerChannelRoutes(api)
registerPluginRoutes(api)
registerCiCleanupRoutes(api)

api.post('/v1/chat', async (c) => {
  if (!openAiEndpoint) {
    return c.json({ error: 'Azure OpenAI not configured' }, 503)
  }

  let body: { messages?: ChatMessage[] }
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400)
  }

  if (!body.messages?.length) {
    return c.json({ error: 'messages array is required' }, 400)
  }

  const token = await credential.getToken('https://cognitiveservices.azure.com/.default')
  if (!token) {
    return c.json({ error: 'Failed to acquire managed identity token' }, 500)
  }

  const url = `${openAiEndpoint.replace(/\/$/, '')}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`

  const aoaiResponse = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: body.messages,
      max_tokens: 800,
      temperature: 0.7,
    }),
  })

  const raw = await aoaiResponse.text()
  if (!aoaiResponse.ok) {
    return c.json({ error: 'Azure OpenAI request failed', detail: raw }, aoaiResponse.status as 502)
  }

  const data = JSON.parse(raw) as {
    choices?: { message?: { content?: string } }[]
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number }
  }

  const reply = data.choices?.[0]?.message?.content ?? ''
  return c.json({
    reply,
    usage: data.usage ?? null,
    model: deployment,
  })
})

root.route('/api', api)
root.route('/', api)

const port = Number(process.env.PORT ?? 8080)

async function main() {
  if (dbEnabled) {
    await migrate()
  }
  serve({ fetch: root.fetch, port })
  console.log(`justup-api listening on :${port} (db=${dbEnabled})`)
}

main().catch((err) => {
  console.error('api startup failed:', err)
  process.exit(1)
})