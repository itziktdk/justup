import type { Hono } from 'hono'
import { dbEnabled, getPool } from './db.js'
import { isSyntheticCiEmail, normalizeSyntheticEmail } from './ci-synthetic.js'
import { brokerAuthOk } from './plugin-broker.js'

type PurgeBody = {
  emails?: unknown
  finalizeUsers?: boolean
}

export function registerCiCleanupRoutes(api: Hono): void {
  api.post('/v1/internal/ci/purge-synthetic-users', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    if (!brokerAuthOk(c)) return c.json({ error: 'Unauthorized' }, 401)

    let body: PurgeBody
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }

    if (!Array.isArray(body.emails) || body.emails.length === 0) {
      return c.json({ error: 'emails array required' }, 400)
    }
    if (body.emails.length > 64) {
      return c.json({ error: 'too many emails' }, 400)
    }

    const emails: string[] = []
    for (const entry of body.emails) {
      if (typeof entry !== 'string') return c.json({ error: 'invalid email entry' }, 400)
      const norm = normalizeSyntheticEmail(entry)
      if (!isSyntheticCiEmail(norm)) {
        return c.json({ error: 'refusing non-synthetic email', email: entry }, 400)
      }
      emails.push(norm)
    }

    const uniqueEmails = [...new Set(emails)]
    const results: unknown[] = []

    for (const email of uniqueEmails) {
      if (body.finalizeUsers === true) {
        const userRow = await getPool().query<{ id: string }>(`SELECT id FROM users WHERE lower(email) = $1`, [
          email,
        ])
        const userId = userRow.rows[0]?.id
        if (!userId) {
          results.push({ email, finalized: true, usersDeleted: 0 })
          continue
        }
        const assistantsLeft = await getPool().query(`SELECT 1 FROM assistants WHERE user_id = $1 LIMIT 1`, [userId])
        if ((assistantsLeft.rowCount ?? 0) > 0) {
          results.push({ email, finalized: false, reason: 'assistants_remain' })
          continue
        }
        const del = await getPool().query(`DELETE FROM users WHERE id = $1 AND lower(email) = $2`, [userId, email])
        results.push({ email, finalized: true, usersDeleted: del.rowCount ?? 0 })
        continue
      }

      const userRow = await getPool().query<{ id: string }>(`SELECT id FROM users WHERE lower(email) = $1`, [email])
      const userId = userRow.rows[0]?.id
      if (!userId) {
        results.push({ email, found: false, assistants: [] })
        continue
      }

      const assistants = await getPool().query<{
        id: string
        namespace: string | null
        tenant_status: string | null
      }>(
        `SELECT a.id, t.namespace, t.status as tenant_status
         FROM assistants a
         LEFT JOIN tenants t ON t.assistant_id = a.id
         WHERE a.user_id = $1`,
        [userId],
      )

      const queued: { id: string; namespace: string | null }[] = []
      for (const row of assistants.rows) {
        if (row.tenant_status && row.tenant_status !== 'deleting') {
          await getPool().query(
            `UPDATE tenants SET status = 'deleting', updated_at = now() WHERE assistant_id = $1`,
            [row.id],
          )
        } else if (!row.tenant_status) {
          await getPool().query(`INSERT INTO tenants (assistant_id, status) VALUES ($1, 'deleting')`, [row.id])
        }
        queued.push({ id: row.id, namespace: row.namespace })
      }

      results.push({ email, found: true, userId, assistants: queued })
    }

    return c.json({ ok: true, results })
  })
}