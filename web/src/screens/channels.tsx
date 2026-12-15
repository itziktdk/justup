import { useEffect, useState } from 'react'
import { linkCode } from '../data'
import { Icon } from '../icons'
import { apiConfigured } from '../lib/api'
import { linkTelegram } from '../lib/auth-api'
import { useStore } from '../store'
import { cx } from '../ui'

export function Channels() {
  const { state, dispatch, toast, confirm } = useStore()
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const telegram = state.telegram
  const left = Math.max(0, Math.ceil((telegram.expiresAt - now) / 1000))
  const expired = telegram.status === 'code' && left <= 0

  useEffect(() => {
    if (telegram.status !== 'code') return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [telegram.status, telegram.expiresAt])

  async function acceptToken(value: string) {
    const clean = value.trim()
    if (clean.length < 8) {
      setError('הטוקן נראה קצר מדי. אפשר גם להשתמש בטוקן לדוגמה.')
      return
    }
    setError('')
    setToken('')
    const assistantId = state.activeId ?? state.assistants[0]?.id
    if (apiConfigured() && !state.demo && assistantId && !clean.includes('DEMO')) {
      try {
        await linkTelegram(assistantId, clean)
        dispatch({
          type: 'telegram',
          telegram: { status: 'connected', masked: `•••• ${clean.slice(-4)}`, bot: '', code: '', expiresAt: 0 },
        })
        toast('Telegram מקושר בחשבון')
        return
      } catch {
        toast('לא הצלחנו לשמור את הטוקן. ננסה שוב.')
        return
      }
    }
    dispatch({
      type: 'telegram',
      telegram: {
        status: 'code',
        masked: `•••• ${clean.slice(-4)}`,
        bot: '',
        code: linkCode(),
        expiresAt: Date.now() + 90_000,
      },
    })
    toast(state.demo ? 'הטוקן נשאר במכשיר. הוא לא נשלח.' : 'שמרנו את הטוקן בצורה מוצפנת.')
  }

  const turn = telegram.status === 'code' ? left / 90 : 0

  return (
    <section className="page channels" id="main">
      <header className="page-head">
        <div>
          <p className="eyebrow">ערוצים</p>
          <h1>איפה עוד אפשר לדבר</h1>
          <p className="lead left">
            השיחה כאן היא הבית. <bdi>Telegram</bdi> מתחבר דרך בוט שלכם. <bdi>WhatsApp</bdi> עדיין לא.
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
                בוט משלכם, דרך <bdi>BotFather</bdi>. לא בוט משותף של <bdi>JustUp</bdi>.
              </p>
            </div>
          </header>
          <ol className="timeline">
            <li className={telegram.status === 'idle' ? 'on' : 'done'}>
              <span>1</span>
              <div>
                <strong>פותחים את BotFather</strong>
                <p>
                  ב־Telegram, אצל <bdi>@BotFather</bdi>. זה החשבון הרשמי. לא שולחים לו סיסמה.
                </p>
              </div>
            </li>
            <li className={telegram.status === 'idle' ? '' : 'done'}>
              <span>2</span>
              <div>
                <strong>יוצרים בוט</strong>
                <p>
                  שולחים <bdi dir="ltr">/newbot</bdi>, בוחרים שם, ואז שם משתמש שמסתיים ב־<bdi>bot</bdi>.
                </p>
              </div>
            </li>
            <li className={telegram.status === 'code' || telegram.status === 'connected' ? 'done' : telegram.status === 'idle' ? 'on' : ''}>
              <span>3</span>
              <div>
                <strong>מעתיקים את הטוקן לכאן</strong>
                <p>הטוקן הוא סוד. בהדגמה הוא לא יוצא מהדפדפן, ולא נשמר אחרי שמסתירים אותו.</p>
                {telegram.status === 'idle' ? (
                  <form
                    className="token-form"
                    onSubmit={(event) => {
                      event.preventDefault()
                      acceptToken(token)
                    }}
                  >
                    <label className="field">
                      <span>טוקן</span>
                      <input
                        value={token}
                        onChange={(event) => setToken(event.target.value)}
                        type="password"
                        autoComplete="off"
                        dir="ltr"
                        placeholder="123456:demo"
                        spellCheck={false}
                      />
                    </label>
                    {error ? <p className="field-error">{error}</p> : null}
                    <div className="row-actions">
                      <button className="btn primary" type="submit">
                        המשך לקוד
                      </button>
                      <button
                        className="btn ghost"
                        type="button"
                        onClick={() => acceptToken('0000000000:DEMO-NOT-A-REAL-TOKEN')}
                      >
                        טוקן לדוגמה
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="masked">
                    נשמר מקומית <bdi dir="ltr">{telegram.masked}</bdi>
                  </p>
                )}
              </div>
            </li>
            <li className={telegram.status === 'connected' ? 'done' : telegram.status === 'code' ? 'on' : ''}>
              <span>4</span>
              <div>
                <strong>מאשרים עם קוד קצר</strong>
                <p>הקוד חי 90 שניות. הוא קושר את הבוט לחשבון, ולא נותן גישה לניהול JustUp.</p>
              </div>
            </li>
          </ol>
        </article>
        <aside className="code-card">
          {telegram.status === 'connected' ? (
            <div className="connected">
              <span className="mark done">
                <Icon name="check" size={18} />
              </span>
              <h2>Telegram מחובר</h2>
              <p>
                הבוט <bdi dir="ltr">{telegram.bot}</bdi> מקושר בהדגמה. לא נשלחה הודעה אמיתית.
              </p>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void confirm({
                    title: 'לנתק את Telegram?',
                    body: 'בהדגמה זה רק משנה את המצב על המסך.',
                    confirm: 'ניתוק',
                    danger: true,
                  }).then((ok) => {
                    if (!ok) return
                    dispatch({ type: 'telegram', telegram: { status: 'idle', masked: '', bot: '', code: '', expiresAt: 0 } })
                    toast('Telegram נותק בהדגמה')
                  })
                }}
              >
                ניתוק
              </button>
            </div>
          ) : telegram.status === 'code' ? (
            <>
              <div className="code-top">
                <svg viewBox="0 0 48 48" className="ring-svg" aria-hidden="true">
                  <circle cx="24" cy="24" r="18" />
                  <circle cx="24" cy="24" r="18" style={{ strokeDasharray: `${2 * Math.PI * 18}`, strokeDashoffset: `${2 * Math.PI * 18 * (1 - (expired ? 0 : turn))}` }} />
                </svg>
                <div>
                  <p>{expired ? 'הקוד פג' : 'קוד חיבור'}</p>
                  <strong dir="ltr">{telegram.code}</strong>
                </div>
              </div>
              <p className="count">{expired ? 'צריך קוד חדש לפני שממשיכים.' : `${left} שניות נשארו`}</p>
              <button
                type="button"
                className="btn primary wide"
                disabled={expired}
                onClick={() => {
                  dispatch({
                    type: 'telegram',
                    telegram: { ...telegram, status: 'connected', bot: '@or_studio_bot' },
                  })
                  toast('Telegram מחובר בהדגמה')
                }}
              >
                הקוד אומת
              </button>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn text"
                  onClick={() =>
                    dispatch({
                      type: 'telegram',
                      telegram: { ...telegram, code: linkCode(), expiresAt: Date.now() + 90_000 },
                    })
                  }
                >
                  <Icon name="refresh" size={16} />
                  קוד חדש
                </button>
                <button
                  type="button"
                  className="btn text"
                  onClick={() => dispatch({ type: 'telegram', telegram: { ...telegram, expiresAt: Date.now() - 1000 } })}
                >
                  הדגמת תפוגה
                </button>
              </div>
            </>
          ) : (
            <div className="connected quiet">
              <Icon name="clock" />
              <h2>הקוד יופיע כאן</h2>
              <p>אחרי הטוקן. הוא קצר־חיים, ובכוונה.</p>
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
