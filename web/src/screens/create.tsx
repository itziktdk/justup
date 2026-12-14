import { useMemo, useState, type FormEvent } from 'react'
import { makeAssistant, PALETTES, PERSONAS, previewLine, SKILLS, TONES } from '../data'
import { go, type Route } from '../route'
import { useStore } from '../store'
import type { PaletteId, SkillId, Tone } from '../types'
import { Avatar, cx } from '../ui'

export function CreateAssistant({ route }: { route: Route }) {
  const { dispatch, toast } = useStore()
  const initial = PERSONAS.find((item) => (route.kind === 'business' ? item.kind === 'business' : item.id === 'personal')) ?? PERSONAS[0]
  const [name, setName] = useState('')
  const [personaId, setPersonaId] = useState(initial.id)
  const [palette, setPalette] = useState<PaletteId>(initial.palette)
  const [tone, setTone] = useState<Tone>(initial.tone)
  const [skills, setSkills] = useState<SkillId[]>(initial.skills)
  const [error, setError] = useState('')
  const persona = PERSONAS.find((item) => item.id === personaId) ?? PERSONAS[0]
  const line = useMemo(() => previewLine(name, tone, persona.kind), [name, tone, persona.kind])

  function choosePersona(id: string) {
    const next = PERSONAS.find((item) => item.id === id)
    if (!next) return
    setPersonaId(id)
    setPalette(next.palette)
    setTone(next.tone)
    setSkills(next.skills)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const clean = name.trim()
    if (clean.length < 2) {
      setError('צריך שם קצר, לפחות שתי אותיות.')
      return
    }
    const assistant = makeAssistant({ name: clean, personaId, palette, tone, skills })
    dispatch({ type: 'create', assistant })
    toast(`${clean} מוכן`)
    go('/chat')
  }

  return (
    <section className="page builder" id="main">
      <header className="page-head column-head">
        <button type="button" className="btn text back" onClick={() => go(persona.kind === 'business' ? '/business/inbox' : '/chat')}>
          ביטול
        </button>
        <div>
          <p className="eyebrow">{persona.kind === 'business' ? 'סוכן לעסק' : 'עוזר אישי'}</p>
          <h1>עוזר חדש</h1>
        </div>
      </header>
      <form className="builder-grid" onSubmit={submit}>
        <div className="builder-form">
          <label className="field">
            <span>שם</span>
            <input value={name} maxLength={24} placeholder="למשל תמר" onChange={(event) => setName(event.target.value)} />
          </label>
          {error ? <p className="field-error">{error}</p> : null}
          <fieldset>
            <legend>דמות</legend>
            <div className="choice-grid">
              {PERSONAS.map((item) => (
                <label key={item.id} className={cx('choice', personaId === item.id && 'picked')}>
                  <input type="radio" name="persona" checked={personaId === item.id} onChange={() => choosePersona(item.id)} />
                  <strong>{item.title}</strong>
                  <small>{item.blurb}</small>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>צבע</legend>
            <div className="swatches">
              {PALETTES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={cx('swatch', palette === item.id && 'picked')}
                  style={{ background: item.a }}
                  aria-label={item.label}
                  aria-pressed={palette === item.id}
                  onClick={() => setPalette(item.id)}
                />
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>סגנון</legend>
            <div className="choice-grid tones">
              {TONES.map((item) => (
                <label key={item.id} className={cx('choice', tone === item.id && 'picked')}>
                  <input type="radio" name="tone" checked={tone === item.id} onChange={() => setTone(item.id)} />
                  <strong>{item.title}</strong>
                  <small>{item.blurb}</small>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>יכולות להמחשה</legend>
            <div className="skill-list">
              {SKILLS.map((skill) => {
                const on = skills.includes(skill.id)
                return (
                  <button
                    type="button"
                    key={skill.id}
                    className={cx('skill', on && 'on')}
                    aria-pressed={on}
                    onClick={() => setSkills((list) => (on ? list.filter((id) => id !== skill.id) : [...list, skill.id]))}
                  >
                    <span>
                      <strong>{skill.title}</strong>
                      <small>{skill.detail}</small>
                    </span>
                    <i>{on ? 'פעיל' : 'כבוי'}</i>
                  </button>
                )
              })}
            </div>
            <p className="micro left">בהדגמה היכולות משנות את ההיכרות. הן לא מתחברות ליומן, למייל או לרשת.</p>
          </fieldset>
          <button className="btn primary" type="submit">
            זה העוזר
          </button>
        </div>
        <aside className="preview-card" aria-label="תצוגה חיה">
          <p>תצוגה חיה</p>
          <div className="preview-chat">
            <header>
              <Avatar palette={palette} label={name || 'עוזר'} seed={`${name}-${palette}`} kind={persona.kind} />
              <div>
                <strong>{name.trim() || 'השם יופיע כאן'}</strong>
                <span>{persona.subtitle}</span>
              </div>
            </header>
            <p>{line}</p>
            <div className="skill-pills">
              {skills.map((id) => (
                <span key={id}>{SKILLS.find((skill) => skill.id === id)?.title}</span>
              ))}
            </div>
          </div>
        </aside>
      </form>
    </section>
  )
}
