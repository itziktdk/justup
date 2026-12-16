import type { Context, Hono } from 'hono'
import { resolveSession } from './auth.js'
import { dbEnabled, getPool } from './db.js'
import { parseAssistantIdParam } from './uuid-param.js'
import {
  GOOGLE_SCOPES,
  MICROSOFT_SCOPES,
  oauthClientConfig,
  oauthRedirectUri,
  scopeValues,
  scopesForProvider,
  type OAuthProvider,
} from './plugin-config.js'
import {
  buildGoogleAuthUrl,
  buildMicrosoftAuthUrl,
  decryptRefreshToken,
  encryptRefreshToken,
  generateOAuthState,
  generatePkcePair,
} from './plugin-oauth.js'
import { handleBrokerRequest } from './plugin-broker.js'
import { tenantNamespace } from './plugin-provision-shared.js'

async function ownedAssistant(assistantId: string, userId: string): Promise<boolean> {
  const owned = await getPool().query(`SELECT 1 FROM assistants WHERE id = $1 AND user_id = $2`, [assistantId, userId])
  return (owned.rowCount ?? 0) > 0
}

async function webBrowsingEnabled(assistantId: string): Promise<boolean> {
  const row = await getPool().query<{ enabled: boolean }>(
    `SELECT enabled FROM assistant_plugin_settings WHERE assistant_id = $1 AND plugin_key = 'web_browsing'`,
    [assistantId],
  )
  return row.rows[0]?.enabled ?? false
}

async function oauthStatus(userId: string, provider: OAuthProvider) {
  const row = await getPool().query<{ status: string; account_hint: string | null; scopes: string[] }>(
    `SELECT status, account_hint, scopes FROM user_plugin_connections WHERE user_id = $1 AND provider = $2`,
    [userId, provider],
  )
  const hit = row.rows[0]
  if (!hit || hit.status !== 'connected') {
    return { connected: false as const, accountHint: null as string | null }
  }
  return { connected: true as const, accountHint: hit.account_hint }
}

function pluginCatalog() {
  return [
    {
      id: 'web_browsing' as const,
      titleHe: 'גלישה ברשת',
      descriptionHe: 'מאפשר לעוזר לקרוא דפי אינטרנט ולחפש מידע עדכני (לפי עוזר).',
      perAssistant: true,
    },
    {
      id: 'google' as const,
      titleHe: 'Google',
      descriptionHe: 'Gmail, יומן Google ו־Drive — אחרי אישור OAuth.',
      perAssistant: false,
      scopesHe: GOOGLE_SCOPES,
    },
    {
      id: 'microsoft' as const,
      titleHe: 'Microsoft 365',
      descriptionHe: 'Outlook, יומן ו־OneDrive — אחרי אישור OAuth.',
      perAssistant: false,
      scopesHe: MICROSOFT_SCOPES,
    },
  ]
}

async function exchangeCode(provider: OAuthProvider, code: string, verifier: string) {
  const client = await oauthClientConfig(provider)
  if (!client.ready) throw new Error('oauth_not_configured')
  const redirectUri = oauthRedirectUri(provider)
  if (provider === 'google') {
    const body = new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code_verifier: verifier,
    })
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (!res.ok) throw new Error(`google_token_${res.status}`)
    return (await res.json()) as { refresh_token?: string; access_token?: string }
  }
  const body = new URLSearchParams({
    client_id: client.clientId,
    client_secret: client.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
    code_verifier: verifier,
  })
  const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) throw new Error(`ms_token_${res.status}`)
  return (await res.json()) as { refresh_token?: string; access_token?: string }
}

async function revokeRemote(provider: OAuthProvider, refreshToken: string) {
  const client = await oauthClientConfig(provider)
  if (!client.ready) return
  if (provider === 'google') {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }).catch(() => undefined)
    return
  }
  void client
}

function pluginsUiRedirect(c: Context, hash = '/plugins') {
  const webOrigin = process.env.PLUGIN_OAUTH_SUCCESS_REDIRECT ?? 'https://gray-sky-0a12e4203.4.azurestaticapps.net'
  return c.redirect(`${webOrigin}/#${hash.replace(/^\//, '')}`, 302)
}

export function registerPluginRoutes(api: Hono): void {
  api.get('/v1/plugins', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const assistantId = parseAssistantIdParam(c.req.query('assistantId') ?? '')
    if (!assistantId || !(await ownedAssistant(assistantId, user.id))) {
      return c.json({ error: 'assistantId required' }, 400)
    }

    const [googleCfg, msCfg] = await Promise.all([oauthClientConfig('google'), oauthClientConfig('microsoft')])
    const [google, microsoft] = await Promise.all([
      oauthStatus(user.id, 'google'),
      oauthStatus(user.id, 'microsoft'),
    ])
    const webOn = await webBrowsingEnabled(assistantId)

    const cards = pluginCatalog().map((card) => {
      if (card.id === 'web_browsing') {
        return {
          ...card,
          availability: 'ready' as const,
          connected: webOn,
          statusHe: webOn ? 'פעיל לעוזר הזה' : 'כבוי',
        }
      }
      if (card.id === 'google') {
        const coming = !googleCfg.ready
        return {
          ...card,
          availability: coming ? ('coming_soon' as const) : ('ready' as const),
          connected: google.connected,
          accountHint: google.accountHint,
          statusHe: coming ? 'בקרוב' : google.connected ? 'מחובר' : 'לא מחובר',
        }
      }
      const coming = !msCfg.ready
      return {
        ...card,
        availability: coming ? ('coming_soon' as const) : ('ready' as const),
        connected: microsoft.connected,
        accountHint: microsoft.accountHint,
        statusHe: coming ? 'בקרוב' : microsoft.connected ? 'מחובר' : 'לא מחובר',
      }
    })

    return c.json({ plugins: cards, assistantId })
  })

  api.post('/v1/plugins/:provider/connect', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const provider = c.req.param('provider') as OAuthProvider
    if (provider !== 'google' && provider !== 'microsoft') return c.json({ error: 'Invalid provider' }, 400)

    const cfg = await oauthClientConfig(provider)
    if (!cfg.ready) {
      return c.json({ availability: 'coming_soon', scopesHe: scopesForProvider(provider) }, 200)
    }

    const { verifier, challenge } = generatePkcePair()
    const state = generateOAuthState()
    const returnTo = c.req.query('returnTo') ?? '/plugins'
    await getPool().query(
      `INSERT INTO plugin_oauth_states (state, user_id, provider, code_verifier, return_to, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + interval '15 minutes')`,
      [state, user.id, provider, verifier, returnTo],
    )

    const redirectUri = oauthRedirectUri(provider)
    const scopes = scopeValues(provider)
    const authUrl =
      provider === 'google'
        ? buildGoogleAuthUrl({
            clientId: cfg.clientId,
            redirectUri,
            state,
            codeChallenge: challenge,
            scopes,
          })
        : buildMicrosoftAuthUrl({
            clientId: cfg.clientId,
            redirectUri,
            state,
            codeChallenge: challenge,
            scopes,
          })

    return c.json({ authUrl, scopesHe: scopesForProvider(provider), state })
  })

  for (const provider of ['google', 'microsoft'] as const) {
    api.get(`/v1/plugins/${provider}/callback`, async (c) => {
      if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
      const code = c.req.query('code')
      const state = c.req.query('state')
      const err = c.req.query('error')
      if (err) return pluginsUiRedirect(c, `/plugins?oauth=error&provider=${provider}`)
      if (!code || !state) return c.json({ error: 'Missing code or state' }, 400)

      const pending = await getPool().query<{
        user_id: string
        provider: OAuthProvider
        code_verifier: string
        return_to: string | null
      }>(
        `SELECT user_id, provider, code_verifier, return_to FROM plugin_oauth_states
         WHERE state = $1 AND expires_at > now()`,
        [state],
      )
      const row = pending.rows[0]
      if (!row || row.provider !== provider) return c.json({ error: 'Invalid state' }, 400)

      try {
        const tokens = await exchangeCode(provider, code, row.code_verifier)
        const refresh = tokens.refresh_token
        if (!refresh) return pluginsUiRedirect(c, `/plugins?oauth=error&provider=${provider}&reason=no_refresh`)
        const enc = encryptRefreshToken(refresh)
        const scopes = scopeValues(provider)
        await getPool().query(
          `INSERT INTO user_plugin_connections (user_id, provider, status, scopes, account_hint, refresh_token_enc, updated_at)
           VALUES ($1, $2, 'connected', $3, NULL, $4, now())
           ON CONFLICT (user_id, provider) DO UPDATE SET
             status = 'connected',
             scopes = EXCLUDED.scopes,
             refresh_token_enc = EXCLUDED.refresh_token_enc,
             updated_at = now()`,
          [row.user_id, provider, scopes, enc],
        )
        await getPool().query(`DELETE FROM plugin_oauth_states WHERE state = $1`, [state])
        await getPool().query(
          `UPDATE tenants SET plugins_synced_at = NULL, updated_at = now()
           WHERE assistant_id IN (SELECT id FROM assistants WHERE user_id = $1)`,
          [row.user_id],
        )
        const dest = row.return_to?.startsWith('/') ? row.return_to : '/plugins'
        return pluginsUiRedirect(c, `${dest}?oauth=ok&provider=${provider}`)
      } catch {
        return pluginsUiRedirect(c, `/plugins?oauth=error&provider=${provider}`)
      }
    })
  }

  api.post('/v1/plugins/:provider/disconnect', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const provider = c.req.param('provider') as OAuthProvider
    if (provider !== 'google' && provider !== 'microsoft') return c.json({ error: 'Invalid provider' }, 400)

    const existing = await getPool().query<{ refresh_token_enc: string }>(
      `SELECT refresh_token_enc FROM user_plugin_connections WHERE user_id = $1 AND provider = $2`,
      [user.id, provider],
    )
    const enc = existing.rows[0]?.refresh_token_enc
    if (enc) await revokeRemote(provider, decryptRefreshToken(enc))
    await getPool().query(`DELETE FROM user_plugin_connections WHERE user_id = $1 AND provider = $2`, [
      user.id,
      provider,
    ])
    await getPool().query(
      `UPDATE tenants SET plugins_synced_at = NULL, updated_at = now()
       WHERE assistant_id IN (SELECT id FROM assistants WHERE user_id = $1)`,
      [user.id],
    )
    return c.json({ ok: true })
  })

  api.put('/v1/plugins/assistants/:assistantId/web-browsing', async (c) => {
    if (!dbEnabled) return c.json({ error: 'Not configured' }, 503)
    const user = await resolveSession(c)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    const assistantId = parseAssistantIdParam(c.req.param('assistantId'))
    if (!assistantId || !(await ownedAssistant(assistantId, user.id))) return c.json({ error: 'Not found' }, 404)

    let body: { enabled?: boolean }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400)
    }
    const enabled = Boolean(body.enabled)
    await getPool().query(
      `INSERT INTO assistant_plugin_settings (assistant_id, plugin_key, enabled, updated_at)
       VALUES ($1, 'web_browsing', $2, now())
       ON CONFLICT (assistant_id, plugin_key) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
      [assistantId, enabled],
    )
    await getPool().query(`UPDATE tenants SET plugins_synced_at = NULL, updated_at = now() WHERE assistant_id = $1`, [
      assistantId,
    ])
    return c.json({ ok: true, enabled, namespace: tenantNamespace(assistantId) })
  })

  api.all('/v1/internal/plugins/broker/google/*', (c) => handleBrokerRequest(c, 'google'))
  api.all('/v1/internal/plugins/broker/microsoft/*', (c) => handleBrokerRequest(c, 'microsoft'))
}