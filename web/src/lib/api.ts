export function apiBase(): string {
  const explicit =
    import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ??
    import.meta.env.VITE_APIM_BASE_URL?.replace(/\/$/, '') ??
    ''
  return explicit
}

export function apiConfigured() {
  if (apiBase()) return true
  return typeof window !== 'undefined'
}

function url(path: string) {
  const base = apiBase()
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

export async function apiFetch(path: string, init?: RequestInit) {
  const res = await fetch(url(path), {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  return res
}

export async function fetchVersion() {
  if (!apiConfigured()) return null
  const res = await apiFetch('/api/v1/version')
  if (!res.ok) throw new Error(`version ${res.status}`)
  return res.json()
}

export async function sendChat(messages: { role: string; content: string }[]) {
  if (!apiConfigured()) return null
  const res = await apiFetch('/api/v1/chat', {
    method: 'POST',
    body: JSON.stringify({ messages }),
  })
  if (!res.ok) {
    const detail = await res.text()
    throw new Error(detail || `chat ${res.status}`)
  }
  return res.json() as Promise<{ reply: string; usage: Record<string, number> | null }>
}