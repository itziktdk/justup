import { randomBytes, createHash } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import type { PoolClient } from 'pg'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Hono } from 'hono'
import { dbEnabled, getPool } from './db.js'
import { rateLimit } from './ratelimit.js'

const SESSION_COOKIE = 'justup_session'
const SESSION_DAYS = 14

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET
  if (!secret) throw new Error('SESSION_SECRET missing')
  return secret
}

function hashToken(token: string): string {
  return createHash('sha256').update(`${token}:${sessionSecret()}`).digest('hex')
}

function clientIp(c: Context): string {
  return c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
}

async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await getPool().query(
    `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, tokenHash, expires.toISOString()],
  )
  return token
}

export async function resolveSession(c: Context): Promise<{ id: string; email: string; firstName: string } | null> {
  if (!dbEnabled) return null
  const token = getCookie(c, SESSION_COOKIE)
  if (!token) return null
  const tokenHash = hashToken(token)
  const result = await getPool().query<{
    id: string
    email: string
    first_name: string
  }>(
    `SELECT u.id, u.email, u.first_name
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  )
  const row = result.rows[0]
  if (!row) return null
  return { id: row.id, email: row.email, firstName: row.first_name }
}

function setSessionCookie(c: Context, token: string) {
  const secure = process.env.COOKIE_SECURE !== 'false'
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  })
}

function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export function registerAuthRoutes(api: Hono): void {
  api.post('/v1/auth/signup', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Accounts are not enabled on this deployment' }, 503)
    if (!rateLimit(`signup:${clientIp(c)}`, 8, 60_000)) {
      return c.json({ error: 'Too many requests' }, 429)
    }

    let body: { email?: string; password?: string; firstName?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400)
    }

    const email = body.email?.trim().toLowerCase() ?? ''
    const password = body.password ?? ''
    const firstName = body.firstName?.trim() ?? ''

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return c.json({ error: 'Invalid email' }, 400)
    }
    if (password.length < 10) {
      return c.json({ error: 'Password must be at least 10 characters' }, 400)
    }
    if (firstName.length < 2) {
      return c.json({ error: 'First name is required' }, 400)
    }

    const passwordHash = await hash(password, {
      // Keep signup under SWA linked-backend ~45s limit on small ACA vCPU (verified hashes remain compatible).
      memoryCost: 4096,
      timeCost: 1,
      parallelism: 1,
    })

    let client: PoolClient | null = null
    try {
      client = await getPool().connect()
      await client.query('BEGIN')
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, first_name) VALUES ($1, $2, $3) RETURNING id`,
        [email, passwordHash, firstName],
      )
      const userId = inserted.rows[0]?.id
      if (!userId) throw new Error('insert failed')

      const assistant = await client.query<{ id: string }>(
        `INSERT INTO assistants (user_id, name, kind, persona_id, persona_label, palette, tone, skills, status, subtitle)
         VALUES ($1, $2, 'personal', 'personal', 'עוזר אישי', 'blue', 'warm', '["calendar","docs","mail"]'::jsonb, 'provisioning', 'עוזר אישי')
         RETURNING id`,
        [userId, 'נועם'],
      )
      const assistantId = assistant.rows[0]?.id
      if (assistantId) {
        await client.query(`INSERT INTO tenants (assistant_id, status) VALUES ($1, 'provisioning')`, [assistantId])
        await client.query(
          `INSERT INTO channels (assistant_id, type, config) VALUES ($1, 'in_app', '{}'::jsonb)`,
          [assistantId],
        )
      }

      await client.query('COMMIT')

      const token = await createSession(userId)
      setSessionCookie(c, token)

      return c.json({
        user: { id: userId, email, firstName },
        assistantId,
      })
    } catch (error) {
      if (client) {
        try {
          await client.query('ROLLBACK')
        } catch {
          /* txn may already be committed */
        }
        client.release()
        client = null
      }
      const code = (error as { code?: string }).code
      if (code === '23505') return c.json({ error: 'Email already registered' }, 409)
      console.error('signup error', error)
      return c.json({ error: 'Signup failed' }, 500)
    } finally {
      client?.release()
    }
  })

  api.post('/v1/auth/login', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Accounts are not enabled on this deployment' }, 503)
    if (!rateLimit(`login:${clientIp(c)}`, 12, 60_000)) {
      return c.json({ error: 'Too many requests' }, 429)
    }

    let body: { email?: string; password?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400)
    }

    const email = body.email?.trim().toLowerCase() ?? ''
    const password = body.password ?? ''
    if (!email || !password) return c.json({ error: 'Email and password required' }, 400)

    let result: { rows: { id: string; email: string; first_name: string; password_hash: string }[] }
    try {
      result = await getPool().query(
        `SELECT id, email, first_name, password_hash FROM users WHERE email = $1`,
        [email],
      )
    } catch (error) {
      console.error('login db error', error)
      return c.json({ error: 'Database unavailable' }, 503)
    }

    const row = result.rows[0]
    if (!row) return c.json({ error: 'Invalid credentials' }, 401)

    const ok = await verify(row.password_hash, password)
    if (!ok) return c.json({ error: 'Invalid credentials' }, 401)

    const token = await createSession(row.id)
    setSessionCookie(c, token)

    return c.json({
      user: { id: row.id, email: row.email, firstName: row.first_name },
    })
  })

  api.post('/v1/auth/logout', async (c) => {
    if (dbEnabled) {
      const token = getCookie(c, SESSION_COOKIE)
      if (token) {
        const tokenHash = hashToken(token)
        await getPool().query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash])
      }
    }
    clearSessionCookie(c)
    return c.json({ ok: true })
  })

  api.get('/v1/auth/me', async (c) => {
    if (!dbEnabled) return c.json({ user: null, assistants: [] })
    const user = await resolveSession(c)
    if (!user) return c.json({ user: null, assistants: [] })

    const assistants = await getPool().query(
      `SELECT a.id, a.name, a.kind, a.persona_id as "personaId", a.persona_label as persona,
              a.palette, a.tone, a.skills, a.status, a.subtitle,
              t.status as "tenantStatus"
       FROM assistants a
       LEFT JOIN tenants t ON t.assistant_id = a.id
       WHERE a.user_id = $1
       ORDER BY a.created_at ASC`,
      [user.id],
    )

    return c.json({
      user: { id: user.id, email: user.email, firstName: user.firstName },
      assistants: assistants.rows,
    })
  })
}