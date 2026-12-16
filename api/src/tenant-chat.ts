import type { Hono } from 'hono'
import { resolveSession } from './auth.js'
import { dbEnabled, getPool } from './db.js'
import { parseAssistantIdParam } from './uuid-param.js'

const routerBase = () => process.env.TENANT_ROUTER_URL?.replace(/\/$/, '') ?? ''

export function registerTenantChatRoutes(api: Hono): void {
  api.post('/v1/assistants/:assistantId/chat', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const base = routerBase()
    if (!base) return c.json({ error: 'Tenant router not configured' }, 503)

    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId) return c.json({ error: 'Not found' }, 404)
    const tenantRow = await getPool().query<{
      namespace: string | null
      status: string
      gateway_token_enc: string | null
      router_path: string | null
    }>(
      `SELECT t.namespace, t.status, t.gateway_token_enc, t.router_path
       FROM tenants t
       JOIN assistants a ON a.id = t.assistant_id
       WHERE t.assistant_id = $1 AND a.user_id = $2`,
      [assistantId, user.id],
    )
    const tenant = tenantRow.rows[0]
    if (!tenant?.namespace || tenant.status !== 'ready' || !tenant.gateway_token_enc) {
      return c.json({ error: 'Tenant not ready', status: tenant?.status ?? 'missing' }, 409)
    }

    let body: { messages?: { role: string; content: string }[]; stream?: boolean }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }
    if (!body.messages?.length) return c.json({ error: 'messages required' }, 400)

    const token = Buffer.from(tenant.gateway_token_enc, 'base64').toString('utf8')
    const path = tenant.router_path ?? `/tenant/${tenant.namespace}`
    const url = `${base}${path}/v1/chat/completions`
    const stream = body.stream !== false

    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messages: body.messages,
        model: 'justup/gpt-4.1-mini',
        stream,
        max_tokens: 800,
      }),
    })

    if (!upstream.ok) {
      const detail = await upstream.text()
      return c.json({ error: 'Tenant gateway error', detail }, 502)
    }

    if (!stream) {
      const data = await upstream.json()
      const reply = data.choices?.[0]?.message?.content ?? ''
      const lastUser = [...body.messages].reverse().find((m) => m.role === 'user')
      if (lastUser?.content?.trim()) {
        await getPool().query(
          `INSERT INTO messages (assistant_id, user_id, role, content, token_usage)
           VALUES ($1, $2, 'user', $3, NULL)`,
          [assistantId, user.id, lastUser.content.trim()],
        )
      }
      if (reply) {
        await getPool().query(
          `INSERT INTO messages (assistant_id, user_id, role, content, token_usage)
           VALUES ($1, $2, 'assistant', $3, $4::jsonb)`,
          [assistantId, user.id, reply, JSON.stringify(data.usage ?? null)],
        )
      }
      return c.json({ reply, usage: data.usage ?? null, source: 'tenant' })
    }

    c.header('Content-Type', 'text/event-stream')
    c.header('Cache-Control', 'no-cache')
    return new Response(upstream.body, { headers: c.res.headers })
  })

  api.get('/v1/assistants/:assistantId/tenant', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId) return c.json({ error: 'Not found' }, 404)
    const result = await getPool().query(
      `SELECT t.status, t.namespace, t.updated_at as "updatedAt", t.last_error as "lastError"
       FROM tenants t JOIN assistants a ON a.id = t.assistant_id
       WHERE t.assistant_id = $1 AND a.user_id = $2`,
      [assistantId, user.id],
    )
    const row = result.rows[0]
    if (!row) return c.json({ error: 'Not found' }, 404)
    return c.json({ tenant: row })
  })
}