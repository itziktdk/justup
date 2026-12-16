import type { Hono } from 'hono'
import { dbEnabled, getPool } from './db.js'
import { resolveSession } from './auth.js'
import { parseAssistantIdParam } from './uuid-param.js'

export function registerAssistantRoutes(api: Hono): void {
  api.get('/v1/assistants', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const result = await getPool().query(
      `SELECT a.id, a.name, a.kind, a.persona_id as "personaId", a.persona_label as persona,
              a.palette, a.tone, a.skills, a.status, a.subtitle,
              t.status as "tenantStatus"
       FROM assistants a
       LEFT JOIN tenants t ON t.assistant_id = a.id
       WHERE a.user_id = $1
       ORDER BY a.created_at ASC`,
      [user.id],
    )
    return c.json({ assistants: result.rows })
  })

  api.patch('/v1/assistants/:id', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const id = parseAssistantIdParam(c.req.param('id'))
    if (!id) return c.json({ error: 'Not found' }, 404)
    let body: { status?: string; name?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }

    if (body.status === 'ready' || body.status === 'active') {
      await getPool().query(
        `UPDATE assistants SET status = $3 WHERE id = $1 AND user_id = $2`,
        [id, user.id, body.status],
      )
    }
    if (body.name) {
      await getPool().query(`UPDATE assistants SET name = $3 WHERE id = $1 AND user_id = $2`, [
        id,
        user.id,
        body.name.trim(),
      ])
    }

    return c.json({ ok: true })
  })

  api.delete('/v1/assistants/:id', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const id = parseAssistantIdParam(c.req.param('id'))
    if (!id) return c.json({ error: 'Not found' }, 404)
    const owned = await getPool().query(`SELECT 1 FROM assistants WHERE id = $1 AND user_id = $2`, [id, user.id])
    if (!owned.rowCount) return c.json({ error: 'Not found' }, 404)

    await getPool().query(
      `UPDATE tenants SET status = 'deleting', updated_at = now()
       WHERE assistant_id = $1`,
      [id],
    )
    return c.json({ ok: true, status: 'deleting' })
  })
}