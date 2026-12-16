import { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from '../icons'
import { apiConfigured } from '../lib/api'
import {
  connectPlugin,
  disconnectPlugin,
  fetchPlugins,
  setWebBrowsing,
  type PluginCard,
} from '../lib/auth-api'
import { useStore } from '../store'
import { cx } from '../ui'

export function Plugins() {
  const { state, toast, confirm } = useStore()
  const assistantId = state.activeId ?? state.assistants[0]?.id
  const live = apiConfigured() && !state.demo && assistantId
  const [cards, setCards] = useState<PluginCard[]>([])
  const [loading, setLoading] = useState(false)
  const [connecting, setConnecting] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!live || !assistantId) return
    setLoading(true)
    try {
      const res = await fetchPlugins(assistantId)
      setCards(res.plugins)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא הצלחנו לטעון תוספים')
    } finally {
      setLoading(false)
    }
  }, [assistantId, live, toast])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const demoCards = useMemo<PluginCard[]>(
    () => [
      {
        id: 'web_browsing',
        titleHe: 'גלישה ברשת',
        descriptionHe: 'העוזר יכול לקרוא דפי אינטרנט ציבוריים.',
        perAssistant: true,
        availability: 'ready',
        connected: false,
        statusHe: 'כבוי',
      },
      {
        id: 'google',
        titleHe: 'Google',
        descriptionHe: 'Gmail, יומן ו־Drive.',
        perAssistant: false,
        availability: 'coming_soon',
        connected: false,
        statusHe: 'בקרוב',
        scopesHe: [
          { scope: 'gmail.readonly', labelHe: 'קריאת Gmail' },
          { scope: 'calendar', labelHe: 'יומן Google' },
        ],
      },
      {
        id: 'microsoft',
        titleHe: 'Microsoft 365',
        descriptionHe: 'Outlook, יומן ו־OneDrive.',
        perAssistant: false,
        availability: 'coming_soon',
        connected: false,
        statusHe: 'בקרוב',
        scopesHe: [{ scope: 'Mail.Read', labelHe: 'קריאת Outlook' }],
      },
    ],
    [],
  )

  const list = live ? cards : demoCards

  async function toggleWeb(on: boolean) {
    if (!assistantId) return
    if (live) {
      await setWebBrowsing(assistantId, on)
      toast(on ? 'גלישה ברשת הופעלה לעוזר הזה' : 'גלישה ברשת הושבתה')
      await refresh()
      return
    }
    setCards((prev) =>
      prev.map((c) =>
        c.id === 'web_browsing' ? { ...c, connected: on, statusHe: on ? 'פעיל לעוזר הזה' : 'כבוי' } : c,
      ),
    )
    toast('בהדגמה — לא נשלח לשרת')
  }

  async function connect(provider: 'google' | 'microsoft') {
    if (!live) {
      toast('חיבור OAuth זמין רק בחשבון חי')
      return
    }
    setConnecting(provider)
    try {
      const res = await connectPlugin(provider)
      if (!res.authUrl) {
        toast('השירות עדיין לא זמין בסביבה הזו')
        return
      }
      const url = new URL(res.authUrl)
      if (url.protocol !== 'https:' || !url.searchParams.get('code_challenge')) {
        throw new Error('כתובת ההרשאה לא תקינה')
      }
      window.location.href = res.authUrl
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא הצלחנו להתחיל חיבור')
    } finally {
      setConnecting(null)
    }
  }

  async function disconnect(provider: 'google' | 'microsoft') {
    if (!live) return
    const ok = await confirm({
      title: provider === 'google' ? 'לנתק את Google?' : 'לנתק את Microsoft 365?',
      body: 'האסימונים יימחקו מהשרת ויופסק חיבור העוזר לחשבון.',
      confirm: 'ניתוק',
      danger: true,
    })
    if (!ok) return
    await disconnectPlugin(provider)
    toast('החיבור נותק')
    await refresh()
  }

  return (
    <section className="page plugins" id="main">
      <header className="page-head">
        <div>
          <p className="eyebrow">תוספים</p>
          <h1>יכולות לעוזר</h1>
          <p className="lead left">
            גלישה ברשת נקבעת לכל עוזר. Google ו־Microsoft 365 מחוברים לחשבון שלכם באישור OAuth — האסימונים מוצפנים ולא
            נכנסים ללוגים.
          </p>
        </div>
      </header>
      {loading && live ? <p className="field-ok">טוען תוספים…</p> : null}
      <div className="plugin-grid">
        {list.map((card) => (
          <article key={card.id} className={cx('plugin-card', card.availability === 'coming_soon' && 'soon')}>
            <header className="plugin-card-head">
              <span className={cx('plugin-icon', card.id)}>
                <Icon name={card.id === 'web_browsing' ? 'globe' : card.id === 'google' ? 'spark' : 'building'} size={20} />
              </span>
              <div>
                <h2>{card.titleHe}</h2>
                <p>{card.descriptionHe}</p>
              </div>
              <span className={cx('pill', card.connected ? 'on' : '')}>{card.statusHe}</span>
            </header>
            {card.scopesHe?.length ? (
              <div className="scope-block">
                <h3>לפני האישור נבקש גישה ל:</h3>
                <ul>
                  {card.scopesHe.map((line) => (
                    <li key={line.scope}>{line.labelHe}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {card.accountHint ? (
              <p className="field-ok" dir="ltr">
                {card.accountHint}
              </p>
            ) : null}
            <footer className="plugin-actions">
              {card.id === 'web_browsing' ? (
                <>
                  <button type="button" className="btn primary" disabled={!assistantId} onClick={() => void toggleWeb(true)}>
                    הפעלה
                  </button>
                  <button type="button" className="btn ghost" disabled={!assistantId} onClick={() => void toggleWeb(false)}>
                    כיבוי
                  </button>
                </>
              ) : card.availability === 'coming_soon' ? (
                <span className="pill">בקרוב</span>
              ) : card.connected ? (
                <button type="button" className="btn ghost" onClick={() => void disconnect(card.id as 'google' | 'microsoft')}>
                  ניתוק
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  disabled={connecting === card.id}
                  onClick={() => void connect(card.id as 'google' | 'microsoft')}
                >
                  {connecting === card.id ? 'פותחים אישור…' : 'חיבור'}
                </button>
              )}
            </footer>
          </article>
        ))}
      </div>
    </section>
  )
}