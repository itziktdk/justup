import { useState } from 'react'
import { go } from '../route'
import { logout } from '../lib/auth-api'
import { apiConfigured } from '../lib/api'
import { useStore } from '../store'
import type { Motion, Theme } from '../types'
import { cx } from '../ui'

const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'בהיר' },
  { id: 'dark', label: 'כהה' },
  { id: 'system', label: 'לפי המערכת' },
]

const MOTIONS: { id: Motion; label: string }[] = [
  { id: 'system', label: 'לפי המערכת' },
  { id: 'reduce', label: 'תמיד שקט' },
]

export function Settings() {
  const { state, dispatch, confirm, toast } = useStore()
  const [name, setName] = useState(state.user?.firstName ?? '')

  return (
    <section className="page settings" id="main">
      <header className="page-head">
        <div>
          <p className="eyebrow">הגדרות</p>
          <h1>החשבון והמראה</h1>
        </div>
      </header>
      <div className="set-block">
        <h2>חשבון</h2>
        <label className="field">
          <span>שם</span>
          <input
            value={name}
            maxLength={24}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if (name.trim() && name.trim() !== state.user?.firstName) {
                dispatch({ type: 'profile', firstName: name })
                toast('השם עודכן')
              }
            }}
          />
        </label>
        <label className="field">
          <span>אימייל</span>
          <input value={state.user?.email ?? ''} readOnly dir="ltr" />
        </label>
      </div>
      <div className="set-block">
        <h2>מראה</h2>
        <div className="segment" role="radiogroup" aria-label="ערכת נושא">
          {THEMES.map((item) => (
            <button key={item.id} type="button" role="radio" aria-checked={state.theme === item.id} className={cx(state.theme === item.id && 'on')} onClick={() => dispatch({ type: 'theme', theme: item.id })}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="set-block">
        <h2>תנועה</h2>
        <p>מלא עוקב אחרי המערכת. שקט מכבה אנימציות גם אם המערכת מאפשרת אותן.</p>
        <div className="segment" role="radiogroup" aria-label="תנועה">
          {MOTIONS.map((item) => (
            <button key={item.id} type="button" role="radio" aria-checked={state.motion === item.id} className={cx(state.motion === item.id && 'on')} onClick={() => dispatch({ type: 'motion', motion: item.id })}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="set-block">
        <h2>הדגמה</h2>
        <div className="stack">
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              dispatch({ type: 'enter-demo' })
              toast('נטען חשבון לדוגמה')
              go('/chat')
            }}
          >
            טעינת חשבון לדוגמה
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              void confirm({
                title: 'להתחיל מחדש?',
                body: 'השיחות וההגדרות המקומיות יימחקו מהדפדפן הזה.',
                confirm: 'איפוס',
                danger: true,
              }).then((ok) => {
                if (!ok) return
                if (apiConfigured()) void logout()
                dispatch({ type: 'sign-out' })
                go('/welcome')
              })
            }}
          >
            איפוס ההדגמה
          </button>
          <button
            type="button"
            className="btn text"
            onClick={() => {
              void confirm({
                title: 'לצאת?',
                body: 'אפשר לחזור ולהתחיל, או להיכנס שוב לחשבון הדוגמה.',
                confirm: 'יציאה',
              }).then((ok) => {
                if (!ok) return
                if (apiConfigured()) void logout()
                dispatch({ type: 'sign-out' })
                go('/welcome')
              })
            }}
          >
            יציאה
          </button>
        </div>
      </div>
      <div className="set-block about">
        <h2>על המסך הזה</h2>
        <p>
          אב־טיפוס של JustUp. אין חיבור ל־OpenClaw, ל־Telegram, ל־WhatsApp או לתשלום. הכיוון החזותי ממשיך את כיוון A: שקט, מדויק, ובגובה העיניים.
        </p>
        <a href="../index.html">לכיווני העיצוב</a>
      </div>
    </section>
  )
}

export function More() {
  const { state, dispatch, confirm } = useStore()
  const next = state.theme === 'dark' ? 'light' : 'dark'
  return (
    <section className="page more" id="main">
      <header className="page-head">
        <h1>עוד</h1>
      </header>
      <div className="more-list">
        <button type="button" onClick={() => go('/plugins')}>
          <strong>תוספים</strong>
          <span>גלישה, Google ו־Microsoft 365</span>
        </button>
        <button type="button" onClick={() => go('/billing')}>
          <strong>שימוש וחיוב</strong>
          <span>מסלול, צריכה ותקרה</span>
        </button>
        <button type="button" onClick={() => go('/settings')}>
          <strong>הגדרות</strong>
          <span>שם, מראה, איפוס</span>
        </button>
        <button type="button" onClick={() => dispatch({ type: 'theme', theme: next })}>
          <strong>{state.theme === 'dark' ? 'מעבר לבהיר' : 'מעבר לכהה'}</strong>
          <span>המסך מתחלף מיד</span>
        </button>
        <button
          type="button"
          onClick={() => {
            void confirm({ title: 'לצאת?', body: 'ההדגמה תתאפס במכשיר הזה.', confirm: 'יציאה' }).then((ok) => {
              if (!ok) return
              dispatch({ type: 'sign-out' })
              go('/welcome')
            })
          }}
        >
          <strong>יציאה</strong>
          <span>חזרה למסך הפתיחה</span>
        </button>
      </div>
    </section>
  )
}
