import type { Context } from 'hono'
import { getPool } from './db.js'
import { decryptRefreshToken } from './plugin-oauth.js'
import { oauthClientConfig, type OAuthProvider } from './plugin-config.js'
import { tenantKeyFromAssistantId } from './plugin-provision-shared.js'

export function brokerAuthOk(c: Context): boolean {
  const expected = process.env.PLUGIN_BROKER_SECRET ?? process.env.SESSION_SECRET ?? ''
  if (!expected) return false
  const header = c.req.header('x-justup-broker-secret') ?? ''
  return header.length > 0 && header === expected
}

export async function resolveBrokerTenant(c: Context): Promise<{
  assistantId: string
  userId: string
  tenantKey: string
} | null> {
  const ns = c.req.header('x-justup-tenant-namespace') ?? c.req.query('namespace') ?? ''
  if (!/^t-[a-f0-9]{12}$/.test(ns)) return null
  const row = await getPool().query<{ assistant_id: string; user_id: string }>(
    `SELECT t.assistant_id, a.user_id
     FROM tenants t
     JOIN assistants a ON a.id = t.assistant_id
     WHERE t.namespace = $1 AND t.status = 'ready'`,
    [ns],
  )
  const hit = row.rows[0]
  if (!hit) return null
  return {
    assistantId: hit.assistant_id,
    userId: hit.user_id,
    tenantKey: tenantKeyFromAssistantId(hit.assistant_id),
  }
}

async function accessTokenForUser(userId: string, provider: OAuthProvider): Promise<string | null> {
  const conn = await getPool().query<{ refresh_token_enc: string; scopes: string[] }>(
    `SELECT refresh_token_enc, scopes FROM user_plugin_connections
     WHERE user_id = $1 AND provider = $2 AND status = 'connected'`,
    [userId, provider],
  )
  const enc = conn.rows[0]?.refresh_token_enc
  const scopes = conn.rows[0]?.scopes ?? []
  if (!enc) return null
  const refresh = decryptRefreshToken(enc)
  const client = await oauthClientConfig(provider)
  if (!client.ready) return null

  if (provider === 'google') {
    const body = new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    })
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { access_token?: string }
    return data.access_token ?? null
  }

  const body = new URLSearchParams({
    client_id: client.clientId,
    client_secret: client.clientSecret,
    refresh_token: refresh,
    grant_type: 'refresh_token',
    scope: scopes.length ? scopes.join(' ') : 'offline_access Mail.Read Mail.Send Calendars.ReadWrite Files.Read',
  })
  const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) return null
  const data = (await res.json()) as { access_token?: string }
  return data.access_token ?? null
}

async function pluginEnabled(assistantId: string, pluginKey: string): Promise<boolean> {
  const row = await getPool().query<{ enabled: boolean }>(
    `SELECT enabled FROM assistant_plugin_settings WHERE assistant_id = $1 AND plugin_key = $2`,
    [assistantId, pluginKey],
  )
  if (pluginKey === 'web_browsing') {
    return row.rowCount ? row.rows[0]!.enabled : false
  }
  if (pluginKey === 'google' || pluginKey === 'microsoft') {
    const conn = await getPool().query(
      `SELECT 1 FROM user_plugin_connections u
       JOIN assistants a ON a.user_id = u.user_id
       WHERE a.id = $1 AND u.provider = $2 AND u.status = 'connected'`,
      [assistantId, pluginKey],
    )
    return (conn.rowCount ?? 0) > 0
  }
  return false
}

function parseConfirmed(c: Context): boolean {
  const raw = c.req.header('x-justup-user-confirmed') ?? ''
  return raw === 'true' || raw === '1'
}

export async function handleBrokerRequest(c: Context, provider: OAuthProvider): Promise<Response> {
  if (!brokerAuthOk(c)) return c.json({ error: 'Unauthorized' }, 401)
  const tenant = await resolveBrokerTenant(c)
  if (!tenant) return c.json({ error: 'Unknown tenant' }, 404)

  const pluginKey = provider
  if (!(await pluginEnabled(tenant.assistantId, pluginKey))) {
    return c.json({ error: 'Plugin not enabled for assistant' }, 403)
  }

  const token = await accessTokenForUser(tenant.userId, provider)
  if (!token) return c.json({ error: 'OAuth not connected or token refresh failed' }, 412)

  const subpath = c.req.path.replace(/^\/v1\/internal\/plugins\/broker\/[^/]+/, '') || '/'

  try {
    if (provider === 'google') {
      return await googleBroker(c, token, subpath)
    }
    return await microsoftBroker(c, token, subpath)
  } catch (err) {
    return c.json({ error: 'Broker error', detail: String(err).slice(0, 200) }, 502)
  }
}

async function googleBroker(c: Context, token: string, subpath: string) {
  const auth = { Authorization: `Bearer ${token}` }
  if (subpath === '/mail/messages' || subpath.startsWith('/mail/messages?')) {
    const q = c.req.query('q') ?? ''
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
    url.searchParams.set('maxResults', '10')
    if (q) url.searchParams.set('q', q)
    const res = await fetch(url, { headers: auth })
    return proxyJson(c, res)
  }
  if (subpath === '/mail/send' && c.req.method.toUpperCase() === 'POST') {
    if (!parseConfirmed(c)) {
      return c.json({ error: 'נדרש אישור מפורש מהמשתמש לפני שליחת דוא״ל', code: 'confirm_required' }, 412)
    }
    const body = await c.req.json()
    const payload = {
      raw: Buffer.from(
        `To: ${body.to}\r\nSubject: ${body.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body.body}`,
      ).toString('base64url'),
    }
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return proxyJson(c, res)
  }
  if (subpath.startsWith('/calendar/events') && c.req.method.toUpperCase() === 'POST') {
    const body = await c.req.json()
    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return proxyJson(c, res)
  }
  if (subpath === '/calendar/events' || subpath.startsWith('/calendar/events?')) {
    const timeMin = c.req.query('from') ?? new Date().toISOString()
    const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
    url.searchParams.set('maxResults', '20')
    url.searchParams.set('singleEvents', 'true')
    url.searchParams.set('orderBy', 'startTime')
    url.searchParams.set('timeMin', timeMin)
    if (c.req.query('to')) url.searchParams.set('timeMax', c.req.query('to')!)
    const res = await fetch(url, { headers: auth })
    return proxyJson(c, res)
  }
  if (subpath === '/drive/search' || subpath.startsWith('/drive/search?')) {
    const q = c.req.query('q') ?? ''
    const url = new URL('https://www.googleapis.com/drive/v3/files')
    url.searchParams.set('pageSize', '10')
    url.searchParams.set('fields', 'files(id,name,mimeType,modifiedTime)')
    if (q) url.searchParams.set('q', `name contains '${q.replace(/'/g, '')}'`)
    const res = await fetch(url, { headers: auth })
    return proxyJson(c, res)
  }
  return c.json({ error: 'Unknown broker path' }, 404)
}

async function microsoftBroker(c: Context, token: string, subpath: string) {
  const auth = { Authorization: `Bearer ${token}` }
  if (subpath === '/mail/messages' || subpath.startsWith('/mail/messages?')) {
    const search = c.req.query('q') ? `?$search="${encodeURIComponent(c.req.query('q')!)}"` : '?$top=10'
    const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages${search}`, { headers: auth })
    return proxyJson(c, res)
  }
  if (subpath === '/mail/send' && c.req.method.toUpperCase() === 'POST') {
    if (!parseConfirmed(c)) {
      return c.json({ error: 'נדרש אישור מפורש מהמשתמש לפני שליחת דוא״ל', code: 'confirm_required' }, 412)
    }
    const body = await c.req.json()
    const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: body.subject,
          body: { contentType: 'Text', content: body.body },
          toRecipients: [{ emailAddress: { address: body.to } }],
        },
      }),
    })
    return proxyJson(c, res)
  }
  if (subpath.startsWith('/calendar/events') && c.req.method.toUpperCase() === 'POST') {
    const body = await c.req.json()
    const res = await fetch('https://graph.microsoft.com/v1.0/me/calendar/events', {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return proxyJson(c, res)
  }
  if (subpath === '/calendar/events' || subpath.startsWith('/calendar/events?')) {
    const params = new URLSearchParams({ $top: '20', $orderby: 'start/dateTime' })
    const res = await fetch(`https://graph.microsoft.com/v1.0/me/calendar/events?${params}`, { headers: auth })
    return proxyJson(c, res)
  }
  if (subpath === '/drive/search' || subpath.startsWith('/drive/search?')) {
    const q = c.req.query('q') ?? ''
    const url = q
      ? `https://graph.microsoft.com/v1.0/me/drive/root/search(q='${q.replace(/'/g, "''")}')?$top=10`
      : 'https://graph.microsoft.com/v1.0/me/drive/root/children?$top=10'
    const res = await fetch(url, { headers: auth })
    return proxyJson(c, res)
  }
  return c.json({ error: 'Unknown broker path' }, 404)
}

async function proxyJson(c: Context, upstream: Response) {
  const text = await upstream.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    // keep text
  }
  return c.json(body, upstream.status as 200)
}