import type { Context, Hono } from 'hono'
import { resolveSession } from './auth.js'
import { deleteBotToken, storeBotToken } from './channel-secrets.js'
import { dbEnabled, getPool } from './db.js'
import { looksLikeBotToken, telegramGetMe } from './telegram.js'
import { parseAssistantIdParam } from './uuid-param.js'

type TelegramChannelConfig = {
  bot?: string
  botId?: number
  linked?: boolean
  demo?: boolean
  botTokenEnc?: string
  kvSecretName?: string
  lastMessageAt?: string | null
  syncState?: 'pending' | 'synced' | 'error'
  syncError?: string
}

function maskToken(token: string): string {
  return `•••• ${token.slice(-4)}`
}

async function ownedAssistant(_c: Context, assistantId: string, userId: string) {
  const owned = await getPool().query(`SELECT 1 FROM assistants WHERE id = $1 AND user_id = $2`, [assistantId, userId])
  return (owned.rowCount ?? 0) > 0
}

export function registerChannelRoutes(api: Hono): void {
  api.post('/v1/assistants/:assistantId/channels/telegram/validate', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId || !(await ownedAssistant(c, assistantId, user.id))) return c.json({ error: 'Not found' }, 404)

    let body: { botToken?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }
    const token = body.botToken?.trim() ?? ''
    if (!token) return c.json({ error: 'botToken required' }, 400)
    if (token.includes('DEMO')) {
      return c.json({ ok: true, demo: true, bot: { username: 'demo_bot', id: 0 } })
    }
    if (!looksLikeBotToken(token)) {
      return c.json({ error: 'הטוקן לא נראה כמו טוקן מ־BotFather' }, 400)
    }

    try {
      const me = await telegramGetMe(token)
      return c.json({
        ok: true,
        bot: { username: me.username, id: me.id, displayName: me.firstName },
      })
    } catch (err) {
      return c.json({ error: 'לא הצלחנו לאמת את הטוקן מול Telegram', detail: String(err) }, 400)
    }
  })

  api.put('/v1/assistants/:assistantId/channels/telegram', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId || !(await ownedAssistant(c, assistantId, user.id))) return c.json({ error: 'Not found' }, 404)

    let body: { botToken?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }
    const token = body.botToken?.trim() ?? ''
    if (!token) return c.json({ error: 'botToken required' }, 400)

    let botUsername = ''
    let botId = 0
    const isDemo = token.includes('DEMO')
    if (!isDemo) {
      if (!looksLikeBotToken(token)) {
        return c.json({ error: 'הטוקן לא נראה כמו טוקן מ־BotFather' }, 400)
      }
      try {
        const me = await telegramGetMe(token)
        botUsername = me.username
        botId = me.id
      } catch {
        return c.json({ error: 'לא הצלחנו לאמת את הטוקן מול Telegram' }, 400)
      }
    } else {
      botUsername = 'demo_bot'
    }

    const prev = await getPool().query<{ config: TelegramChannelConfig }>(
      `SELECT config FROM channels WHERE assistant_id = $1 AND type = 'telegram'`,
      [assistantId],
    )
    const oldCfg = prev.rows[0]?.config
    if (oldCfg?.kvSecretName) {
      await deleteBotToken(assistantId, { kvSecretName: oldCfg.kvSecretName })
    }

    const stored = isDemo ? null : await storeBotToken(assistantId, token)

    const config: TelegramChannelConfig = {
      bot: botUsername ? `@${botUsername.replace(/^@/, '')}` : '',
      botId: botId || undefined,
      linked: true,
      demo: isDemo || undefined,
      lastMessageAt: oldCfg?.lastMessageAt ?? null,
      syncState: 'pending',
      syncError: '',
      ...(stored?.mode === 'kv'
        ? { kvSecretName: stored.kvSecretName }
        : stored?.mode === 'local'
          ? { botTokenEnc: stored.botTokenEnc }
          : {}),
    }

    await getPool().query(
      `INSERT INTO channels (assistant_id, type, config, enabled, updated_at)
       VALUES ($1, 'telegram', $2::jsonb, true, now())
       ON CONFLICT (assistant_id, type) DO UPDATE
       SET config = EXCLUDED.config, enabled = true, updated_at = now()`,
      [assistantId, JSON.stringify(config)],
    )

    await getPool().query(`UPDATE tenants SET updated_at = now(), channels_synced_at = NULL WHERE assistant_id = $1`, [
      assistantId,
    ])

    return c.json({
      ok: true,
      linked: true,
      bot: config.bot,
      masked: maskToken(token),
      syncState: 'pending',
    })
  })

  api.delete('/v1/assistants/:assistantId/channels/telegram', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId || !(await ownedAssistant(c, assistantId, user.id))) return c.json({ error: 'Not found' }, 404)

    const row = await getPool().query<{ config: TelegramChannelConfig }>(
      `SELECT config FROM channels WHERE assistant_id = $1 AND type = 'telegram'`,
      [assistantId],
    )
    const cfg = row.rows[0]?.config
    if (cfg?.kvSecretName) {
      await deleteBotToken(assistantId, { kvSecretName: cfg.kvSecretName })
    }

    await getPool().query(
      `UPDATE channels SET enabled = false, config = '{}'::jsonb, updated_at = now()
       WHERE assistant_id = $1 AND type = 'telegram'`,
      [assistantId],
    )
    await getPool().query(`UPDATE tenants SET updated_at = now(), channels_synced_at = NULL WHERE assistant_id = $1`, [
      assistantId,
    ])

    return c.json({ ok: true, linked: false })
  })

  api.get('/v1/assistants/:assistantId/channels/telegram', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId || !(await ownedAssistant(c, assistantId, user.id))) return c.json({ error: 'Not found' }, 404)

    const row = await getPool().query<{ config: TelegramChannelConfig; enabled: boolean; updated_at: Date }>(
      `SELECT config, enabled, updated_at FROM channels WHERE assistant_id = $1 AND type = 'telegram'`,
      [assistantId],
    )
    const ch = row.rows[0]
    if (!ch || !ch.enabled) return c.json({ linked: false })

    const cfg = ch.config ?? {}
    const tenant = await getPool().query<{ channels_synced_at: Date | null }>(
      `SELECT channels_synced_at FROM tenants WHERE assistant_id = $1`,
      [assistantId],
    )
    const syncedAt = tenant.rows[0]?.channels_synced_at

    let syncState = cfg.syncState ?? 'pending'
    if (syncedAt && ch.updated_at && syncedAt >= ch.updated_at) {
      syncState = cfg.syncState === 'error' ? 'error' : 'synced'
    }

    return c.json({
      linked: true,
      bot: cfg.bot ?? '',
      lastMessageAt: cfg.lastMessageAt ?? null,
      syncState,
      syncError: cfg.syncError ?? '',
      updatedAt: ch.updated_at?.toISOString?.() ?? null,
    })
  })
}