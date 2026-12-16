import type { Hono } from 'hono'
import { dbEnabled, getPool } from './db.js'
import { resolveSession } from './auth.js'
import { parseAssistantIdParam } from './uuid-param.js'

export function registerMessageRoutes(api: Hono): void {
  api.get('/v1/assistants/:assistantId/messages', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId) return c.json({ error: 'Not found' }, 404)
    const owned = await getPool().query(`SELECT 1 FROM assistants WHERE id = $1 AND user_id = $2`, [
      assistantId,
      user.id,
    ])
    if (!owned.rowCount) return c.json({ error: 'Not found' }, 404)

    const result = await getPool().query(
      `SELECT id, role, content, created_at as "createdAt"
       FROM messages
       WHERE assistant_id = $1 AND user_id = $2
       ORDER BY created_at ASC
       LIMIT 500`,
      [assistantId, user.id],
    )
    return c.json({ messages: result.rows })
  })

  api.post('/v1/assistants/:assistantId/messages', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId) return c.json({ error: 'Not found' }, 404)
    let body: { role?: string; content?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }
    if (!body.content?.trim() || !body.role) return c.json({ error: 'role and content required' }, 400)

    const owned = await getPool().query(`SELECT 1 FROM assistants WHERE id = $1 AND user_id = $2`, [
      assistantId,
      user.id,
    ])
    if (!owned.rowCount) return c.json({ error: 'Not found' }, 404)

    const inserted = await getPool().query<{ id: string; created_at: string }>(
      `INSERT INTO messages (assistant_id, user_id, role, content)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [assistantId, user.id, body.role, body.content.trim()],
    )
    return c.json({ message: inserted.rows[0] })
  })
}