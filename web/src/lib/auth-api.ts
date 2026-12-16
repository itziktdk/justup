import { apiConfigured, apiFetch } from './api'

export type ApiUser = { id: string; email: string; firstName: string }

export type ApiAssistant = {
  id: string
  name: string
  kind: string
  personaId?: string
  persona?: string
  palette?: string
  tone?: string
  skills?: string[]
  status: string
  subtitle?: string
  tenantStatus?: string
}

export async function fetchMe(): Promise<{ user: ApiUser | null; assistants: ApiAssistant[] } | null> {
  if (!apiConfigured()) return null
  const res = await apiFetch('/api/v1/auth/me')
  if (!res.ok) return null
  return res.json()
}

export async function signup(payload: { email: string; password: string; firstName: string }) {
  const res = await apiFetch('/api/v1/auth/signup', { method: 'POST', body: JSON.stringify(payload) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `signup ${res.status}`)
  return data as { user: ApiUser; assistantId?: string }
}

export async function login(payload: { email: string; password: string }) {
  const res = await apiFetch('/api/v1/auth/login', { method: 'POST', body: JSON.stringify(payload) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `login ${res.status}`)
  return data as { user: ApiUser }
}

export async function logout() {
  await apiFetch('/api/v1/auth/logout', { method: 'POST', body: '{}' })
}

export async function markAssistantReady(assistantId: string) {
  await apiFetch(`/api/v1/assistants/${assistantId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'active' }),
  })
}

export async function fetchMessages(assistantId: string) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/messages`)
  if (!res.ok) return []
  const data = (await res.json()) as { messages: { id: string; role: string; content: string }[] }
  return data.messages
}

export async function saveMessage(assistantId: string, role: string, content: string) {
  await apiFetch(`/api/v1/assistants/${assistantId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ role, content }),
  })
}

export async function fetchTenantStatus(assistantId: string) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/tenant`)
  if (!res.ok) return null
  return res.json() as Promise<{ tenant: { status: string } }>
}

export async function sendTenantChat(assistantId: string, messages: { role: string; content: string }[]) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/chat`, {
    method: 'POST',
    body: JSON.stringify({ messages, stream: false }),
  })
  if (!res.ok) {
    const detail = await res.text()
    throw new Error(detail || `tenant chat ${res.status}`)
  }
  return res.json() as Promise<{ reply: string; source?: string }>
}

export type TelegramValidateResult = {
  ok: boolean
  demo?: boolean
  bot: { username: string; id: number; displayName?: string }
}

export async function validateTelegramToken(assistantId: string, botToken: string) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/channels/telegram/validate`, {
    method: 'POST',
    body: JSON.stringify({ botToken }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `telegram validate ${res.status}`)
  }
  return data as TelegramValidateResult
}

export async function fetchTelegramChannel(assistantId: string) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/channels/telegram`)
  if (!res.ok) return { linked: false as const }
  return res.json() as Promise<{
    linked: boolean
    bot?: string
    syncState?: string
    lastMessageAt?: string | null
    syncError?: string
  }>
}

export async function linkTelegram(assistantId: string, botToken: string) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/channels/telegram`, {
    method: 'PUT',
    body: JSON.stringify({ botToken }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `telegram ${res.status}`)
  return data as { ok: boolean; bot?: string; masked?: string; syncState?: string }
}

export async function unlinkTelegram(assistantId: string) {
  const res = await apiFetch(`/api/v1/assistants/${assistantId}/channels/telegram`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`telegram delete ${res.status}`)
  return res.json()
}

export type PluginCard = {
  id: 'web_browsing' | 'google' | 'microsoft'
  titleHe: string
  descriptionHe: string
  perAssistant: boolean
  availability: 'ready' | 'coming_soon'
  connected: boolean
  statusHe: string
  accountHint?: string | null
  scopesHe?: { scope: string; labelHe: string }[]
}

export async function fetchPlugins(assistantId: string) {
  const res = await apiFetch(`/api/v1/plugins?assistantId=${encodeURIComponent(assistantId)}`)
  if (!res.ok) throw new Error(`plugins ${res.status}`)
  return res.json() as Promise<{ plugins: PluginCard[] }>
}

export async function connectPlugin(provider: 'google' | 'microsoft') {
  const res = await apiFetch(`/api/v1/plugins/${provider}/connect`, { method: 'POST', body: '{}' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `connect ${res.status}`)
  return data as { authUrl?: string; availability?: string }
}

export async function disconnectPlugin(provider: 'google' | 'microsoft') {
  const res = await apiFetch(`/api/v1/plugins/${provider}/disconnect`, { method: 'POST', body: '{}' })
  if (!res.ok) throw new Error(`disconnect ${res.status}`)
  return res.json()
}

export async function setWebBrowsing(assistantId: string, enabled: boolean) {
  const res = await apiFetch(`/api/v1/plugins/assistants/${assistantId}/web-browsing`, {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
  if (!res.ok) throw new Error(`web-browsing ${res.status}`)
  return res.json()
}