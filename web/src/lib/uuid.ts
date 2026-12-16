const ASSISTANT_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isAssistantUuid(id: string | undefined | null): boolean {
  return Boolean(id && ASSISTANT_UUID.test(id))
}