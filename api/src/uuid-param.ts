const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Returns assistant id or null when the path segment is not a UUID (avoid Postgres 22P02). */
export function parseAssistantIdParam(raw: string | undefined): string | null {
  const id = raw?.trim() ?? ''
  if (!id || !UUID_RE.test(id)) return null
  return id
}