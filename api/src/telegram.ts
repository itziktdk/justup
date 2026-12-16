export type TelegramBotIdentity = {
  id: number
  username: string
  firstName: string
  canJoinGroups?: boolean
}

export type TelegramFetch = typeof fetch

const API_ROOT = process.env.TELEGRAM_API_ROOT ?? 'https://api.telegram.org'

/** Basic shape check before calling Telegram. */
export function looksLikeBotToken(token: string): boolean {
  return /^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token)
}

export async function telegramGetMe(
  botToken: string,
  fetchImpl: TelegramFetch = fetch,
): Promise<TelegramBotIdentity> {
  const url = `${API_ROOT}/bot${botToken}/getMe`
  const res = await fetchImpl(url, { method: 'GET' })
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean
    description?: string
    result?: {
      id?: number
      username?: string
      first_name?: string
      can_join_groups?: boolean
    }
  }
  if (!res.ok || !body.ok || !body.result?.id || !body.result.username) {
    const detail = body.description ?? `HTTP ${res.status}`
    throw new Error(`Telegram getMe failed: ${detail}`)
  }
  return {
    id: body.result.id,
    username: body.result.username,
    firstName: body.result.first_name ?? '',
    canJoinGroups: body.result.can_join_groups,
  }
}