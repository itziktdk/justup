import { useEffect, useState, type ReactNode } from 'react'
import { apiConfigured, fetchVersion } from '../lib/api'

const DEMO_METRICS = [
  { assistant: 'סטודיו אור · מכירות', tokens: 18420, limit: 50000 },
  { assistant: 'אישי · ברירת מחדל', tokens: 3920, limit: 20000 },
]

const DEMO_CATALOG = [
  { name: 'JustUp API', version: '1.0.0', environment: 'production' },
  { name: 'JustUp AI Gateway', version: '1.0.0', environment: 'production' },
]

export function Gateway() {
  const [version, setVersion] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!apiConfigured()) return
    fetchVersion()
      .then(setVersion)
      .catch((e) => setError(String(e)))
  }, [])

  return (
    <section className="page gateway">
      <header className="page-head">
        <h1>AI Gateway</h1>
        <p>מפתחות, שימוש במודלים וקטלוג ה‑API. נתוני שימוש מסומנים כהדגמה עד חיבור מלא ל‑API Center.</p>
      </header>

      <ShortCard title="מצב חיבור">
        {apiConfigured() ? (
          <p>
            מחובר לשער APIM
            {version ? (
              <>
                {' '}
                · גרסת API <code dir="ltr">{String(version.api)}</code> · build{' '}
                <code dir="ltr">{String(version.build)}</code>
              </>
            ) : error ? (
              <span className="warn"> · שגיאה: {error}</span>
            ) : (
              ' · טוען…'
            )}
          </p>
        ) : (
          <p>
            לא הוגדרו <code dir="ltr">VITE_APIM_BASE_URL</code> ו‑<code dir="ltr">VITE_APIM_SUBSCRIPTION_KEY</code>{' '}
            בזמן בנייה. הסביבה מציגה נתוני הדגמה.
          </p>
        )}
      </ShortCard>

      <ShortCard title="מפתחות / מנויים">
        <p>מנוי APIM production מנוהל בשירות. אין מפתחות בדפדפן בפרודקשן — השתמשו ב‑Entra או בהחלפת מפתח בזמן build ב‑CI בלבד.</p>
        <p className="demo-tag">חלק מהשדות: נתוני הדגמה</p>
        <table className="data-table">
          <thead>
            <tr>
              <th>שם</th>
              <th>מצב</th>
              <th>תקרת בקשות</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>justup-prod-sub</td>
              <td>פעיל</td>
              <td>120/דקה · 5000/יום</td>
            </tr>
          </tbody>
        </table>
      </ShortCard>

      <ShortCard title="שימוש בטוקנים לפי עוזר">
        <p className="demo-tag">נתוני הדגמה</p>
        <ul className="metric-list">
          {DEMO_METRICS.map((row) => (
            <li key={row.assistant}>
              <span>{row.assistant}</span>
              <meter value={row.tokens} max={row.limit} />
              <small>
                {row.tokens.toLocaleString('he-IL')} / {row.limit.toLocaleString('he-IL')}
              </small>
            </li>
          ))}
        </ul>
      </ShortCard>

      <ShortCard title="קטלוג API (API Center)">
        <table className="data-table">
          <thead>
            <tr>
              <th>API</th>
              <th>גרסה</th>
              <th>סביבה</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_CATALOG.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td dir="ltr">{row.version}</td>
                <td>{row.environment}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ShortCard>

      <ShortCard title="מודלים">
        <ul>
          <li>
            <strong>gpt-4.1-mini</strong> (GlobalStandard) — ברירת מחדל לשיחה בעברית
          </li>
        </ul>
        <p className="demo-tag">מגבלות טוקן ב‑APIM: TPM שבועי + מדידה ב‑Application Insights</p>
      </ShortCard>
    </section>
  )
}

function ShortCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="card">
      <h2>{title}</h2>
      {children}
    </article>
  )
}