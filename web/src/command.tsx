import { useEffect, useMemo, useState } from 'react'
import { go } from './route'
import { useStore } from './store'
import { Icon } from './icons'

type Item = { id: string; label: string; hint: string; run: () => void }

export function CommandPalette() {
  const { state, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => !value)
        setQuery('')
      }
    }
    const openPalette = () => {
      setQuery('')
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('justup-palette', openPalette)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('justup-palette', openPalette)
    }
  }, [])

  const items = useMemo<Item[]>(() => {
    const dark = state.theme === 'dark'
    const base: Item[] = [
      { id: 'chat', label: 'שיחה', hint: 'המסך הראשי', run: () => go('/chat') },
      { id: 'new', label: 'עוזר חדש', hint: 'שם, דמות, תצוגה חיה', run: () => go('/new') },
      { id: 'channels', label: 'ערוצים', hint: 'Telegram ו־WhatsApp', run: () => go('/channels') },
      { id: 'business', label: 'עסק', hint: 'שיחות הלקוחות', run: () => go('/business/inbox') },
      { id: 'billing', label: 'שימוש וחיוב', hint: 'תקרה ומסלול', run: () => go('/billing') },
      { id: 'settings', label: 'הגדרות', hint: 'מראה וחשבון', run: () => go('/settings') },
      {
        id: 'theme',
        label: dark ? 'מצב בהיר' : 'מצב כהה',
        hint: 'החלפה מיידית',
        run: () => dispatch({ type: 'theme', theme: dark ? 'light' : 'dark' }),
      },
      ...state.assistants.map((assistant) => ({
        id: assistant.id,
        label: assistant.name,
        hint: assistant.status === 'sleeping' ? 'ישן' : assistant.subtitle,
        run: () => {
          dispatch({ type: 'active', id: assistant.id })
          go('/chat')
        },
      })),
    ]
    const q = query.trim()
    return q ? base.filter((item) => `${item.label} ${item.hint}`.includes(q)) : base
  }, [query, state.assistants, state.theme, dispatch])

  useEffect(() => setCursor(0), [query, open])

  if (!open) return null
  return (
    <div className="modal-back cmd-back" onMouseDown={() => setOpen(false)}>
      <div
        className="cmd"
        role="dialog"
        aria-modal="true"
        aria-label="חיפוש"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="sheet-handle" aria-hidden="true" />
        <label className="cmd-search">
          <Icon name="search" size={18} />
          <input
            autoFocus
            value={query}
            placeholder="חיפוש עוזר, מסך, או פעולה"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setOpen(false)
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setCursor((value) => Math.min(items.length - 1, value + 1))
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setCursor((value) => Math.max(0, value - 1))
              }
              if (event.key === 'Enter' && items[cursor]) {
                items[cursor].run()
                setOpen(false)
              }
            }}
          />
          <kbd>esc</kbd>
        </label>
        <ul>
          {items.length === 0 ? <li className="cmd-empty">אין תוצאה</li> : null}
          {items.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                className={index === cursor ? 'on' : ''}
                onMouseEnter={() => setCursor(index)}
                onClick={() => {
                  item.run()
                  setOpen(false)
                }}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
