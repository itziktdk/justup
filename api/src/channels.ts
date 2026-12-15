import type { Hono } from 'hono'
import { resolveSession } from './auth.js'
import { encryptSecret } from './crypto.js'
import { dbEnabled, getPool } from './db.js'

export function registerChannelRoutes(api: Hono): void {
  api.put('/v1/assistants/:assistantId/channels/telegram', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = c.req.param('assistantId')
    let body: { botToken?: string; botUsername?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }
    const token = body.botToken?.trim()
    if (!token) return c.json({ error: 'botToken required' }, 400)

    const owned = await getPool().query(`SELECT 1 FROM assistants WHERE id = $1 AND user_id = $2`, [
      assistantId,
      user.id,
    ])
    if (!owned.rowCount) return c.json({ error: 'Not found' }, 404)

    const enc = encryptSecret(token)
    await getPool().query(
      `INSERT INTO channels (assistant_id, type, config, enabled)
       VALUES ($1, 'telegram', $2::jsonb, true)
       ON CONFLICT (assistant_id, type) DO UPDATE SET config = EXCLUDED.config, enabled = true`,
      [assistantId, JSON.stringify({ botTokenEnc: enc, bot: body.botUsername ?? '', linked: true })],
    )

    await getPool().query(
      `UPDATE tenants SET updated_at = now() WHERE assistant_id = $1`,
      [assistantId],
    )

    return c.json({ ok: true, linked: true })
  })

  api.get('/v1/assistants/:assistantId/channels/telegram', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const assistantId = c.req.param('assistantId')
    const row = await getPool().query(`SELECT config, enabled FROM channels WHERE assistant_id = $1 AND type = 'telegram'`, [
      assistantId,
    ])
    const ch = row.rows[0]
    if (!ch) return c.json({ linked: false })
    return c.json({
      linked: ch.enabled,
      bot: (ch.config as { bot?: string })?.bot ?? '',
    })
  })
}