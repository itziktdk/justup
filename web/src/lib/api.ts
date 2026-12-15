const base = import.meta.env.VITE_APIM_BASE_URL?.replace(/\/$/, '') ?? ''

export function apiConfigured() {
  return Boolean(base)
}

export async function fetchVersion() {
  if (!apiConfigured()) return null
  const res = await fetch(`${base}/api/v1/version`)
  if (!res.ok) throw new Error(`version ${res.status}`)
  return res.json()
}

export async function sendChat(messages: { role: string; content: string }[]) {
  if (!apiConfigured()) return null
  const res = await fetch(`${base}/api/v1/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages }),
  })
  if (!res.ok) {
    const detail = await res.text()
    throw new Error(detail || `chat ${res.status}`)
  }
  return res.json() as Promise<{ reply: string; usage: Record<string, number> | null }>
}