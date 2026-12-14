import { useEffect, useMemo, useState } from 'react'
import { suggestReply, uid } from '../data'
import { Icon } from '../icons'
import { go, type BusinessSection } from '../route'
import { useStore } from '../store'
import type { LeadStatus } from '../types'
import { Avatar, cx } from '../ui'

const SECTIONS: { id: BusinessSection; label: string; icon: 'inbox' | 'people' | 'chart' | 'book' | 'shield' }[] = [
  { id: 'inbox', label: 'שיחות', icon: 'inbox' },
  { id: 'leads', label: 'לידים', icon: 'people' },
  { id: 'analytics', label: 'מדדים', icon: 'chart' },
  { id: 'knowledge', label: 'ידע', icon: 'book' },
  { id: 'guardrails', label: 'גבולות', icon: 'shield' },
]

const LEAD_LABEL: Record<LeadStatus, string> = {
  new: 'חדש',
  talk: 'בשיחה',
  offer: 'הצעה',
  won: 'נסגר',
}

export function BusinessNav({ section, onPick }: { section: BusinessSection; onPick?: () => void }) {
  return (
    <nav className="biz-nav" aria-label="אזור העסק">
      {SECTIONS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={section === item.id ? 'page' : undefined}
          onClick={() => {
            go(`/business/${item.id}`)
            onPick?.()
          }}
        >
          <Icon name={item.icon} size={18} />
          {item.label}
        </button>
      ))}
    </nav>
  )
}

export function Business({ section }: { section: BusinessSection }) {
  const { state } = useStore()
  const agent = state.assistants.find((item) => item.kind === 'business') ?? state.assistants[0]
  return (
    <section className="page biz" id="main">
      <header className="page-head">
        <div className="biz-id">
          {agent ? <Avatar palette={agent.palette} status={agent.status} label={agent.name} size={44} seed={agent.id} kind={agent.kind} /> : null}
          <div>
            <p className="eyebrow">סטודיו אור · סוכן ללקוחות</p>
            <h1>{SECTIONS.find((item) => item.id === section)?.label}</h1>
          </div>
        </div>
        <button type="button" className="btn ghost" onClick={() => go('/new?kind=business')}>
          <Icon name="plus" size={16} />
          סוכן נוסף
        </button>
      </header>
      <BusinessNav section={section} />
      {section === 'inbox' ? <Inbox /> : null}
      {section === 'leads' ? <Leads /> : null}
      {section === 'analytics' ? <Analytics /> : null}
      {section === 'knowledge' ? <Knowledge /> : null}
      {section === 'guardrails' ? <Guardrails /> : null}
    </section>
  )
}

function useWide() {
  const [wide, setWide] = useState(() => matchMedia('(min-width: 960px)').matches)
  useEffect(() => {
    const media = matchMedia('(min-width: 960px)')
    const onChange = () => setWide(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return wide
}

function Inbox() {
  const { state, dispatch } = useStore()
  const wide = useWide()
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  useEffect(() => {
    if (wide && !openId && state.threads[0]) setOpenId(state.threads[0].id)
  }, [wide, openId, state.threads])
  const [draft, setDraft] = useState('')
  const threads = state.threads.filter((thread) => `${thread.name} ${thread.company} ${thread.preview}`.includes(query.trim()))
  const open = state.threads.find((thread) => thread.id === openId) ?? null
  const agent = state.assistants.find((item) => item.kind === 'business') ?? state.assistants[0]

  useEffect(() => {
    if (openId) dispatch({ type: 'read-thread', id: openId })
  }, [openId, dispatch])

  function send(text: string) {
    if (!open || !text.trim()) return
    dispatch({
      type: 'thread-message',
      threadId: open.id,
      message: { id: uid(), role: 'agent', text: text.trim(), time: 'עכשיו' },
    })
    setDraft('')
  }

  return (
    <div className={cx('inbox', open && 'has-thread')}>
      <div className="inbox-list">
        <label className="search">
          <Icon name="search" size={16} />
          <span className="sr">חיפוש שיחה</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="חיפוש לפי שם" />
        </label>
        {threads.length === 0 ? <p className="empty-copy">{state.threads.length === 0 ? 'כשלקוחות יכתבו, השיחות יופיעו כאן.' : 'אין שיחה שמתאימה לחיפוש.'}</p> : null}
        {threads.map((thread) => (
          <button key={thread.id} type="button" className={cx('thread-row', openId === thread.id && 'current')} onClick={() => setOpenId(thread.id)}>
            <span className="initial">{thread.name.slice(0, 1)}</span>
            <span>
              <strong>
                {thread.name}
                {thread.unread ? <i>{thread.unread}</i> : null}
              </strong>
              <small>{thread.preview}</small>
            </span>
            <em>{thread.time}</em>
          </button>
        ))}
      </div>
      <div className="inbox-thread">
        {open ? (
          <>
            <header>
              <button type="button" className="icon-btn mobile-back" onClick={() => setOpenId(null)} aria-label="חזרה לשיחות">
                <Icon name="back" />
              </button>
              <div>
                <strong>{open.name}</strong>
                <span>
                  {open.company} · {open.tag}
                </span>
              </div>
            </header>
            <div className="bubble-col">
              {open.messages.map((message) => (
                <p key={message.id} className={cx('biz-bubble', message.role)}>
                  <small>
                    {message.role === 'agent' && agent ? (
                      <Avatar palette={agent.palette} status={agent.status} size={18} label="" seed={agent.id} kind="business" dot={false} />
                    ) : null}
                    {message.role === 'customer' ? open.name : 'הסוכן'}
                  </small>
                  {message.text}
                </p>
              ))}
            </div>
            <form
              className="biz-compose"
              onSubmit={(event) => {
                event.preventDefault()
                send(draft)
              }}
            >
              <button
                type="button"
                className="btn ghost"
                onClick={() => setDraft(suggestReply(open.messages.at(-1)?.text ?? '', state.guardrails))}
              >
                הצעת תשובה
              </button>
              <textarea value={draft} rows={2} onChange={(event) => setDraft(event.target.value)} placeholder="תשובה בשם הסוכן" />
              <button className="btn primary" type="submit" disabled={!draft.trim()}>
                שליחה
              </button>
            </form>
          </>
        ) : (
          <div className="empty-copy desktop-only">בחרו שיחה. ההצעה נכתבת לפי הגבולות שהגדרתם.</div>
        )}
      </div>
    </div>
  )
}

function Leads() {
  const { state, dispatch } = useStore()
  const columns: LeadStatus[] = ['new', 'talk', 'offer', 'won']
  if (state.leads.length === 0) return <p className="empty-copy">לידים יופיעו כאן כשמישהו ישאיר פרטים בשיחה.</p>
  return (
    <div className="lead-board">
      {columns.map((status) => (
        <section key={status}>
          <header>
            <h2>{LEAD_LABEL[status]}</h2>
            <span>{state.leads.filter((lead) => lead.status === status).length}</span>
          </header>
          {state.leads
            .filter((lead) => lead.status === status)
            .map((lead) => (
              <article key={lead.id} className="lead-card">
                <strong>{lead.name}</strong>
                <span>{lead.company}</span>
                <p>{lead.need}</p>
                <em>{lead.heat}</em>
                <label>
                  <span className="sr">סטטוס של {lead.name}</span>
                  <select value={lead.status} onChange={(event) => dispatch({ type: 'lead', id: lead.id, status: event.target.value as LeadStatus })}>
                    {columns.map((option) => (
                      <option key={option} value={option}>
                        {LEAD_LABEL[option]}
                      </option>
                    ))}
                  </select>
                </label>
              </article>
            ))}
        </section>
      ))}
    </div>
  )
}

function Analytics() {
  const points = useMemo(() => [18, 22, 19, 27, 31, 29, 36], [])
  const chart = useMemo(() => chartPaths(points), [points])
  return (
    <div className="analytics">
      <p className="micro left">מספרים להמחשה, לא מדידה חיה.</p>
      <div className="stat-grid">
        <article>
          <span>שיחות השבוע</span>
          <strong>128</strong>
        </article>
        <article>
          <span>נענו בלי אדם</span>
          <strong>76%</strong>
        </article>
        <article>
          <span>זמן לתשובה ראשונה</span>
          <strong>כ־40 שנ׳</strong>
        </article>
      </div>
      <article className="chart-card">
        <header>
          <h2>שיחות בשבעת הימים</h2>
          <span>א׳ עד ש׳</span>
        </header>
        <svg viewBox="0 0 640 220" role="img" aria-label="עלייה מתונה בשיחות לאורך השבוע">
          <path className="area" d={chart.area} />
          <path className="line" d={chart.line} />
        </svg>
        <div className="days">
          {['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
      </article>
      <article className="topics">
        <h2>על מה שואלים</h2>
        {[
          ['מיתוג', 82],
          ['הצעת מחיר', 64],
          ['זמנים', 41],
        ].map(([label, width]) => (
          <div key={label}>
            <span>{label}</span>
            <i>
              <b style={{ width: `${width}%` }} />
            </i>
          </div>
        ))}
      </article>
    </div>
  )
}

function chartPaths(values: number[]) {
  const width = 640
  const height = 200
  const max = Math.max(...values) * 1.25
  const pts = values.map((value, index) => [
    width - (index / (values.length - 1)) * width,
    height - (value / max) * 160 - 16,
  ])
  let line = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let index = 0; index < pts.length - 1; index += 1) {
    const current = pts[index]
    const next = pts[index + 1]
    const mid = (current[0] + next[0]) / 2
    line += ` C${mid.toFixed(1)},${current[1].toFixed(1)} ${mid.toFixed(1)},${next[1].toFixed(1)} ${next[0].toFixed(1)},${next[1].toFixed(1)}`
  }
  const first = pts[0]
  const last = pts[pts.length - 1]
  const area = `${line} L${last[0].toFixed(1)},${height} L${first[0].toFixed(1)},${height} Z`
  return { line, area }
}

function Knowledge() {
  const { state, dispatch, toast } = useStore()
  const [hot, setHot] = useState(false)

  function add(files: FileList | File[]) {
    Array.from(files).forEach((file) => {
      const id = uid()
      const size = file.size > 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(file.size / 1024))}KB`
      dispatch({ type: 'add-file', file: { id, name: file.name, size, state: 'reading' } })
      window.setTimeout(() => dispatch({ type: 'file-ready', id }), 700)
    })
  }

  return (
    <div className="knowledge">
      <div
        className={cx('drop', hot && 'hot')}
        onDragOver={(event) => {
          event.preventDefault()
          setHot(true)
        }}
        onDragLeave={() => setHot(false)}
        onDrop={(event) => {
          event.preventDefault()
          setHot(false)
          if (event.dataTransfer.files.length) add(event.dataTransfer.files)
        }}
      >
        <Icon name="upload" />
        <strong>גררו לכאן קובץ, או בחרו מהמחשב</strong>
        <span>PDF, טקסט, Markdown. ההעלאה מדומה ונשארת במכשיר.</span>
        <label className="btn ghost">
          בחירת קבצים
          <input
            type="file"
            hidden
            multiple
            onChange={(event) => {
              if (event.target.files?.length) add(event.target.files)
              event.target.value = ''
            }}
          />
        </label>
      </div>
      <ul className="file-list">
        {state.files.map((file) => (
          <li key={file.id}>
            <Icon name="book" size={18} />
            <span>
              <strong>{file.name}</strong>
              <small>
                {file.size} · {file.state === 'ready' ? 'מוכן' : 'נקרא'}
              </small>
            </span>
            <button
              type="button"
              aria-label={`הסרת ${file.name}`}
              onClick={() => {
                const snapshot = file
                dispatch({ type: 'remove-file', id: file.id })
                toast('הקובץ הוסר', {
                  label: 'ביטול',
                  onClick: () => dispatch({ type: 'add-file', file: snapshot }),
                })
              }}
            >
              <Icon name="trash" size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Guardrails() {
  const { state, dispatch } = useStore()
  const [probe, setProbe] = useState('כמה עולה חבילת מיתוג?')
  const answer = suggestReply(probe, state.guardrails)
  return (
    <div className="guards">
      <ul>
        {state.guardrails.map((rule) => (
          <li key={rule.id}>
            <div>
              <strong>{rule.title}</strong>
              <p>{rule.detail}</p>
            </div>
            <button type="button" className={cx('switch', rule.on && 'on')} role="switch" aria-checked={rule.on} aria-label={rule.title} onClick={() => dispatch({ type: 'guard', id: rule.id, on: !rule.on })}>
              <span />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="trybox"
        onSubmit={(event) => {
          event.preventDefault()
        }}
      >
        <h2>נסו משפט של לקוח</h2>
        <label>
          <span className="sr">משפט לדוגמה</span>
          <textarea value={probe} rows={3} onChange={(event) => setProbe(event.target.value)} />
        </label>
        <p className="agent-answer">{answer}</p>
        <button type="button" className="btn text" onClick={() => go('/chat')}>
          שיחת ניסיון מלאה עם הסוכן
        </button>
      </form>
    </div>
  )
}
