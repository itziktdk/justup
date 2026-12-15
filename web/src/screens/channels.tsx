import { useCallback, useEffect, useState } from 'react'
import { Icon } from '../icons'
import { apiConfigured } from '../lib/api'
import {
  fetchTelegramChannel,
  linkTelegram,
  unlinkTelegram,
  validateTelegramToken,
} from '../lib/auth-api'
import { useStore } from '../store'
import { cx } from '../ui'

function formatWhen(iso: string) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function Channels() {
  const { state, dispatch, toast, confirm } = useStore()
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const [validatedBot, setValidatedBot] = useState('')
  const [saving, setSaving] = useState(false)

  const telegram = state.telegram
  const assistantId = state.activeId ?? state.assistants[0]?.id
  const live = apiConfigured() && !state.demo && assistantId

  const refreshStatus = useCallback(async () => {
    if (!live) return
    const row = await fetchTelegramChannel(assistantId!)
    if (!row.linked) {
      dispatch({
        type: 'telegram',
        telegram: { status: 'idle', masked: '', bot: '', syncState: '', lastMessageAt: '', syncError: '' },
      })
      return
    }
    dispatch({
      type: 'telegram',
      telegram: {
        status: 'connected',
        masked: telegram.masked || '••••',
        bot: row.bot ?? '',
        syncState: (row.syncState as typeof telegram.syncState) ?? 'pending',
        lastMessageAt: row.lastMessageAt ?? '',
        syncError: row.syncError ?? '',
      },
    })
  }, [assistantId, dispatch, live, telegram.masked])

  useEffect(() => {
    void refreshStatus()
    if (!live) return
    const timer = window.setInterval(() => void refreshStatus(), 12_000)
    return () => window.clearInterval(timer)
  }, [live, refreshStatus])

  async function checkToken() {
    const clean = token.trim()
    if (clean.length < 8) {
      setError('הטוקן נראה קצר מדי. ודאו שהעתקתם את כל מה ש־BotFather שלח.')
      return
    }
    setError('')
    setChecking(true)
    setValidatedBot('')
    try {
      if (live) {
        const res = await validateTelegramToken(assistantId!, clean)
        const name = res.bot.username.replace(/^@/, '')
        setValidatedBot(`@${name}`)
        toast(`מזהים את הבוט @${name}`)
        return
      }
      if (clean.includes('DEMO')) {
        setValidatedBot('@demo_bot')
        toast('טוקן לדוגמה — לא נשלח לשרת.')
        return
      }
      setValidatedBot('@my_bot')
      toast('בהדגמה: הטוקן נשאר במכשיר.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'לא הצלחנו לאמת את הטוקן.')
    } finally {
      setChecking(false)
    }
  }

  async function saveToken() {
    const clean = token.trim()
    if (!clean) return
    setSaving(true)
    try {
      if (live) {
        const saved = await linkTelegram(assistantId!, clean)
        dispatch({
          type: 'telegram',
          telegram: {
            status: 'connected',
            masked: saved.masked ?? `•••• ${clean.slice(-4)}`,
            bot: saved.bot ?? validatedBot,
            syncState: (saved.syncState as typeof telegram.syncState) ?? 'pending',
            lastMessageAt: '',
            syncError: '',
          },
        })
        setToken('')
        setValidatedBot('')
        toast('שמרנו את הבוט. העוזר מסנכרן את הערוץ בענן.')
        return
      }
      dispatch({
        type: 'telegram',
        telegram: {
          status: 'connected',
          masked: `•••• ${clean.slice(-4)}`,
          bot: validatedBot || '@demo_bot',
          syncState: '',
          lastMessageAt: '',
          syncError: '',
        },
      })
      setToken('')
      toast(state.demo ? 'הטוקן נשאר במכשיר.' : 'שמרנו בהדגמה.')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא הצלחנו לשמור את הטוקן.')
    } finally {
      setSaving(false)
    }
  }

  const syncLabel =
    telegram.syncState === 'synced'
      ? 'מחובר בענן'
      : telegram.syncState === 'pending'
        ? 'מסנכרן לענן…'
        : telegram.syncState === 'error'
          ? 'שגיאת סנכרון'
          : ''

  return (
    <section className="page channels" id="main">
      <header className="page-head">
        <div>
          <p className="eyebrow">ערוצים</p>
          <h1>איפה עוד אפשר לדבר</h1>
          <p className="lead left">
            השיחה כאן היא הבית. <bdi>Telegram</bdi> מתחבר דרך בוט משלכם. <bdi>WhatsApp</bdi> עדיין לא.
          </p>
        </div>
      </header>
      <div className="channel-grid">
        <article className="guide">
          <header className="channel-title">
            <span className="channel-badge tg">
              <Icon name="link" size={18} />
            </span>
            <div>
              <h2>
                <bdi>Telegram</bdi>
              </h2>
              <p>
                בוט משלכם מ־<bdi>BotFather</bdi>. הטוקן נשמר מוצפן ולא מופיע בלוגים.
              </p>
            </div>
          </header>
          <ol className="timeline">
            <li className={telegram.status === 'idle' ? 'on' : 'done'}>
              <span>1</span>
              <div>
                <strong>יוצרים בוט ב־BotFather</strong>
                <p>
                  ב־Telegram אצל <bdi>@BotFather</bdi> שולחים <bdi dir="ltr">/newbot</bdi> ובוחרים שם משתמש שמסתיים ב־
                  <bdi>bot</bdi>.
                </p>
              </div>
            </li>
            <li className={validatedBot || telegram.status === 'connected' ? 'done' : telegram.status === 'idle' ? 'on' : ''}>
              <span>2</span>
              <div>
                <strong>מדביקים את הטוקן ומאמתים</strong>
                <p>לוחצים «בודקים מול Telegram» — נראה את שם הבוט לפני שמירה.</p>
                {telegram.status !== 'connected' ? (
                  <form
                    className="token-form"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void checkToken()
                    }}
                  >
                    <label className="field">
                      <span>טוקן הבוט</span>
                      <input
                        value={token}
                        onChange={(event) => setToken(event.target.value)}
                        type="password"
                        autoComplete="off"
                        dir="ltr"
                        placeholder="123456789:AAH…"
                        spellCheck={false}
                      />
                    </label>
                    {validatedBot ? (
                      <p className="field-ok">
                        הבוט שזיהינו: <bdi dir="ltr">{validatedBot}</bdi>
                      </p>
                    ) : null}
                    {error ? <p className="field-error">{error}</p> : null}
                    <div className="row-actions">
                      <button className="btn primary" type="submit" disabled={checking}>
                        {checking ? 'בודקים…' : 'בודקים מול Telegram'}
                      </button>
                      <button
                        className="btn ghost"
                        type="button"
                        disabled={checking || saving}
                        onClick={() => {
                          setToken('0000000000:DEMO-NOT-A-REAL-TOKEN')
                          setValidatedBot('@demo_bot')
                        }}
                      >
                        טוקן לדוגמה
                      </button>
                    </div>
                    <button
                      className="btn primary wide"
                      type="button"
                      disabled={!validatedBot || saving}
                      onClick={() => void saveToken()}
                    >
                      {saving ? 'שומרים…' : 'שומרים ומחברים'}
                    </button>
                  </form>
                ) : (
                  <p className="masked">
                    טוקן שמור <bdi dir="ltr">{telegram.masked}</bdi>
                  </p>
                )}
              </div>
            </li>
            <li className={telegram.status === 'connected' ? 'done' : ''}>
              <span>3</span>
              <div>
                <strong>שולחים הודעה לבוט</strong>
                <p>אחרי שהסנכרון בענן מסתיים, תקבלו תשובה בעברית. ב־DM ראשון אולי תצטרכו לאשר pairing ב־OpenClaw.</p>
              </div>
            </li>
          </ol>
        </article>
        <aside className="code-card">
          {telegram.status === 'connected' ? (
            <div className="connected">
              <span className={cx('mark', telegram.syncState === 'error' ? 'warn' : 'done')}>
                <Icon name={telegram.syncState === 'error' ? 'shield' : 'check'} size={18} />
              </span>
              <h2>Telegram מחובר</h2>
              <p>
                הבוט <bdi dir="ltr">{telegram.bot}</bdi>
                {syncLabel ? (
                  <>
                    {' '}
                    · <span>{syncLabel}</span>
                  </>
                ) : null}
              </p>
              {telegram.lastMessageAt ? (
                <p className="count">הודעה אחרונה: {formatWhen(telegram.lastMessageAt)}</p>
              ) : (
                <p className="count">עדיין לא ראינו הודעה מהבוט.</p>
              )}
              {telegram.syncError ? <p className="field-error">{telegram.syncError}</p> : null}
              <div className="row-actions">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    dispatch({
                      type: 'telegram',
                      telegram: {
                        ...telegram,
                        status: 'idle',
                      },
                    })
                    setToken('')
                    setValidatedBot('')
                    toast('אפשר להדביק טוקן חדש כדי לסובב.')
                  }}
                >
                  סיבוב טוקן
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    void confirm({
                      title: 'לנתק את Telegram?',
                      body: 'הבוט יפסיק לקבל תשובות מהעוזר בענן.',
                      confirm: 'ניתוק',
                      danger: true,
                    }).then(async (ok) => {
                      if (!ok) return
                      if (live) await unlinkTelegram(assistantId!)
                      dispatch({
                        type: 'telegram',
                        telegram: {
                          status: 'idle',
                          masked: '',
                          bot: '',
                          syncState: '',
                          lastMessageAt: '',
                          syncError: '',
                        },
                      })
                      toast('Telegram נותק')
                    })
                  }}
                >
                  ניתוק
                </button>
              </div>
            </div>
          ) : (
            <div className="connected quiet">
              <Icon name="clock" />
              <h2>סטטוס החיבור</h2>
              <p>אחרי שמירה תראו כאן אם הבוט עלה בענן ומתי הגיעה הודעה אחרונה.</p>
            </div>
          )}
          <article className={cx('soon')}>
            <header>
              <span className="channel-badge wa">
                <Icon name="clock" size={16} />
              </span>
              <div>
                <h2>
                  <bdi>WhatsApp</bdi>
                </h2>
                <span className="pill">בקרוב</span>
              </div>
            </header>
            <p>עדיין סוגרים איך החיבור יעבוד. אין כאן תהליך, כדי לא להראות משהו שלא נפתח.</p>
          </article>
        </aside>
      </div>
    </section>
  )
}