import assert from 'node:assert/strict'
import test from 'node:test'
import { looksLikeBotToken, telegramGetMe } from './telegram.js'

test('looksLikeBotToken accepts BotFather shape', () => {
  assert.equal(looksLikeBotToken('7123456789:AAHdqTcvj8xN5n0Kk1o2p3q4r5s6t7u8v9w0'), true)
  assert.equal(looksLikeBotToken('short'), false)
})

test('telegramGetMe parses ok response', async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        result: { id: 42, username: 'my_bot', first_name: 'My' },
      }),
      { status: 200 },
    )

  const me = await telegramGetMe('123:abc', mockFetch as typeof fetch)
  assert.equal(me.username, 'my_bot')
  assert.equal(me.id, 42)
})

test('telegramGetMe throws on Telegram error body', async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ ok: false, description: 'Unauthorized' }), { status: 200 })

  await assert.rejects(() => telegramGetMe('bad', mockFetch as typeof fetch), /Unauthorized/)
})