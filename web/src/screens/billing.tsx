import { useState } from 'react'
import { formatTokens, Meter } from '../ui'
import { capped, useStore } from '../store'
import { cx } from '../ui'

export function Billing() {
  const { state, dispatch, toast } = useStore()
  const [selected, setSelected] = useState(state.activeId ?? state.assistants[0]?.id ?? '')
  const current = state.assistants.find((item) => item.id === selected) ?? state.assistants[0]
  const usage = current ? state.usage[current.id] : undefined

  return (
    <section className="page billing" id="main">
      <header className="page-head">
        <div>
          <p className="eyebrow">שימוש וחיוב</p>
          <h1>המסלול והתקרה</h1>
          <p className="lead left">הכיוון: עלות תשתית מוגדרת כפול שתיים, ועוד שימוש במודלים. אין כאן מחירון מאושר. המספרים להמחשה.</p>
        </div>
      </header>
      <div className="plans">
        <button
          type="button"
          className={cx('plan', state.plan === 'personal' && 'picked')}
          onClick={() => {
            dispatch({ type: 'plan', plan: 'personal' })
            toast('מסלול אישי בהדגמה')
          }}
        >
          <span>אישי</span>
          <strong>סביבה מנוהלת אחת</strong>
          <p>עוזר אישי, שיחה כאן, וחיבור Telegram כשמוכנים.</p>
          {state.plan === 'personal' ? <em>פעיל</em> : <em>לבחירה</em>}
        </button>
        <button
          type="button"
          className={cx('plan', state.plan === 'business' && 'picked')}
          onClick={() => {
            dispatch({ type: 'plan', plan: 'business' })
            toast('מסלול עסקי בהדגמה')
          }}
        >
          <span>עסקי</span>
          <strong>סוכן ללקוחות</strong>
          <p>שיחות, לידים, ידע וגבולות. בנוסף לעוזר האישי.</p>
          {state.plan === 'business' ? <em>פעיל</em> : <em>לבחירה</em>}
        </button>
      </div>
      <h2 className="section-title">צריכה לפי עוזר</h2>
      <ul className="usage-list">
        {state.assistants.map((assistant) => {
          const row = state.usage[assistant.id] ?? { used: 0, cap: 300000 }
          const pct = Math.round((row.used / Math.max(row.cap, 1)) * 100)
          return (
            <li key={assistant.id}>
              <button type="button" className={cx(selected === assistant.id && 'picked')} onClick={() => setSelected(assistant.id)}>
                <span>
                  <strong>{assistant.name}</strong>
                  <small>
                    {assistant.kind === 'business' ? 'עסק' : 'אישי'} · {pct}% מהתקרה
                  </small>
                </span>
                <Meter value={row.used} max={row.cap} label={`צריכת ${assistant.name}`} />
                <bdi dir="ltr">
                  {formatTokens(row.used)} / {formatTokens(row.cap)}
                </bdi>
              </button>
            </li>
          )
        })}
      </ul>
      {current && usage ? (
        <div className="cap-editor">
          <div>
            <h2>תקרה ל{current.name}</h2>
            <p>כשהצריכה נוגעת בתקרה, השיחה נעצרת עד שמרחיבים. בלי הפתעה בסוף החודש.</p>
          </div>
          <label>
            <span>
              <bdi dir="ltr">{formatTokens(usage.cap)}</bdi> טוקנים
            </span>
            <input
              type="range"
              min={20000}
              max={500000}
              step={10000}
              dir="ltr"
              value={usage.cap}
              aria-valuetext={`${formatTokens(usage.cap)} טוקנים`}
              onChange={(event) => dispatch({ type: 'cap', id: current.id, cap: Number(event.target.value) })}
            />
          </label>
          {capped(state, current.id) ? <p className="field-error">הצריכה כבר מעל התקרה. השיחה עם {current.name} ממתינה.</p> : null}
        </div>
      ) : (
        <p className="empty-copy">אחרי שיוקם עוזר, הצריכה תופיע כאן.</p>
      )}
    </section>
  )
}
