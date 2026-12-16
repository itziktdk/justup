import { useEffect, useRef, useState } from 'react'
import { greeting, paletteOf, PROMPTS, replyFor, SAMPLE_NOTE, TONES, uid } from '../data'
import { apiConfigured, sendChat } from '../lib/api'
import { fetchMessages, saveMessage, sendTenantChat } from '../lib/auth-api'
import { isAssistantUuid } from '../lib/uuid'
import { Icon } from '../icons'
import { Markdown } from '../markdown'
import { capped, useStore } from '../store'
import type { Attachment, Message, Tone } from '../types'
import { Avatar, cx } from '../ui'

const waits = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

export function Chat() {
  const { state, dispatch, toast, confirm } = useStore()
  const assistant = state.assistants.find((item) => item.id === state.activeId) ?? state.assistants[0]
  const messages = state.messages.filter((item) => item.assistantId === assistant?.id)
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [thinking, setThinking] = useState(false)
  const [partial, setPartial] = useState<string | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [menu, setMenu] = useState(false)
  const [attachOpen, setAttachOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [announce, setAnnounce] = useState('')
  const [listening, setListening] = useState(false)
  const [veil, setVeil] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const seenAssistant = useRef<string | null>(null)
  const stick = useRef(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const runLock = useRef(false)
  const stopRef = useRef(false)
  const greetedOnce = useRef<string | null>(null)
  const assistCount = messages.filter((item) => item.role === 'assistant').length
  const lastAssistantId = [...messages].reverse().find((item) => item.role === 'assistant')?.id
  const prevAssist = useRef(assistCount)
  const [arrived, setArrived] = useState(false)

  const reduce = document.documentElement.dataset.motion === 'reduce'
  const blocked = assistant ? capped(state, assistant.id) : false

  useEffect(() => {
    const el = scroller.current
    if (!el || !stick.current) return
    el.scrollTop = el.scrollHeight
  }, [messages.length, partial, thinking, assistant?.id])

  useEffect(() => {
    if (!assistant) return
    if (seenAssistant.current === null) {
      seenAssistant.current = assistant.id
      return
    }
    if (seenAssistant.current === assistant.id) return
    seenAssistant.current = assistant.id
    setVeil(true)
    const timer = window.setTimeout(() => setVeil(false), reduce ? 0 : 340)
    return () => window.clearTimeout(timer)
  }, [assistant?.id, reduce])

  useEffect(() => {
    if (assistCount > prevAssist.current) {
      setArrived(true)
      const timer = window.setTimeout(() => setArrived(false), 640)
      prevAssist.current = assistCount
      return () => window.clearTimeout(timer)
    }
    prevAssist.current = assistCount
  }, [assistCount])

  useEffect(() => {
    if (!state.born) return
    const timer = window.setTimeout(() => dispatch({ type: 'born-seen' }), 1800)
    return () => window.clearTimeout(timer)
  }, [state.born, dispatch])

  useEffect(() => {
    if (state.demo || !assistant || !apiConfigured()) return
    void (async () => {
      const rows = await fetchMessages(assistant.id)
      if (!rows.length) return
      dispatch({
        type: 'replace-thread',
        assistantId: assistant.id,
        messages: rows.map((row) => ({
          id: row.id,
          assistantId: assistant.id,
          role: row.role as Message['role'],
          text: row.content,
        })),
      })
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistant?.id, state.demo])

  useEffect(() => {
    if (!assistant || messages.length || state.greeted[assistant.id]) return
    if (greetedOnce.current === assistant.id) return
    greetedOnce.current = assistant.id
    dispatch({ type: 'greeted', id: assistant.id })
    const text = greeting(state.user?.firstName ?? '', assistant)
    void runAssistant(text)
    // The greeting should happen once per assistant visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistant?.id])

  async function play(text: string) {
    if (reduce) {
      setPartial(text)
      return text
    }
    let index = 0
    while (index < text.length) {
      if (stopRef.current) return text.slice(0, index)
      const step = text[index] === '\n' ? 1 : 2
      index = Math.min(text.length, index + step)
      setPartial(text.slice(0, index))
      await waits(12)
    }
    return text
  }

  async function runAssistant(text: string, card?: Message['card']) {
    if (!assistant || runLock.current) return
    runLock.current = true
    stopRef.current = false
    setAnnounce(`${assistant.name} כותב`)
    setThinking(true)
    await waits(reduce ? 40 : 680)
    if (stopRef.current) {
      setThinking(false)
      runLock.current = false
      return
    }
    setThinking(false)
    setStreaming(true)
    const shown = await play(text)
    setPartial(null)
    setStreaming(false)
    const finalText = shown.trim()
    if (finalText) {
      const assistantMessage: Message = {
        id: uid(),
        assistantId: assistant.id,
        role: 'assistant',
        text: finalText,
        card: stopRef.current ? undefined : card,
      }
      dispatch({ type: 'add-message', message: assistantMessage })
      if (!state.demo && apiConfigured()) {
        void saveMessage(assistant.id, 'assistant', finalText)
      }
      dispatch({ type: 'usage', id: assistant.id, amount: Math.max(400, Math.round(finalText.length * 1.7)) })
    }
    setAnnounce(`התקבלה תשובה מ${assistant.name}`)
    runLock.current = false
  }

  async function send(text = draft) {
    if (!assistant || !isAssistantUuid(assistant.id) || runLock.current || blocked) return
    const clean = text.trim()
    if (!clean && !attachment) return
    const file = attachment
    setDraft('')
    setAttachment(null)
    setAttachOpen(false)
    const userMessage: Message = {
      id: uid(),
      assistantId: assistant.id,
      role: 'user',
      text: clean || 'קובץ מצורף',
      attachment: file ?? undefined,
    }
    dispatch({ type: 'add-message', message: userMessage })
    if (!state.demo && apiConfigured() && clean) {
      void saveMessage(assistant.id, 'user', clean)
    }
    dispatch({ type: 'usage', id: assistant.id, amount: Math.max(200, clean.length * 2) })
    if (assistant.status === 'sleeping') dispatch({ type: 'status', id: assistant.id, status: 'active' })
    const result = replyFor({
      assistant: assistant.status === 'sleeping' ? { ...assistant, status: 'active' } : assistant,
      text: clean || 'הנה תמונה',
      hasImage: file?.kind === 'image',
      awaitingName: state.awaitingName,
      guardrails: state.guardrails,
    })
    if (result.renameTo) dispatch({ type: 'rename', id: assistant.id, name: result.renameTo })
    if (result.clearAwaiting) dispatch({ type: 'awaiting', value: false })
    if (apiConfigured() && !state.demo && !file && clean) {
      const history = [
        ...messages.map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.text,
        })),
        { role: 'user' as const, content: clean },
      ]
      try {
        const tenantResult = await sendTenantChat(assistant.id, history)
        if (tenantResult.reply) {
          await runAssistant(tenantResult.reply)
          return
        }
      } catch {
        try {
          const apiResult = await sendChat(history)
          if (apiResult?.reply) {
            await runAssistant(apiResult.reply)
            if (apiResult.usage?.total_tokens) {
              dispatch({ type: 'usage', id: assistant.id, amount: apiResult.usage.total_tokens })
            }
            return
          }
        } catch {
          toast('שגיאה בשער ה-API — מציגים תשובת הדגמה')
        }
      }
    }
    await runAssistant(result.text, result.card)
  }

  async function retry() {
    if (!assistant || runLock.current) return
    const last = [...messages].reverse().find((item) => item.role === 'assistant')
    const previous = [...messages].reverse().find((item) => item.role === 'user')
    if (!last || !previous) return
    dispatch({ type: 'delete-message', id: last.id })
    const result = replyFor({
      assistant,
      text: previous.text,
      hasImage: previous.attachment?.kind === 'image',
      awaitingName: false,
      guardrails: state.guardrails,
    })
    await runAssistant(result.text, result.card)
  }

  async function copyMessage(message: Message) {
    const text = [message.text, message.card?.body].filter(Boolean).join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      toast('הועתק')
    } catch {
      toast('לא הצלחנו להעתיק')
    }
  }

  function onFile(file: File) {
    if (file.type.startsWith('image/')) {
      if (file.size > 2_000_000) {
        toast('התמונה גדולה מדי להדגמה. עד 2MB.')
        return
      }
      const reader = new FileReader()
      reader.onload = () => setAttachment({ name: file.name, url: String(reader.result), kind: 'image' })
      reader.readAsDataURL(file)
    } else {
      setAttachment({ name: file.name, kind: 'file' })
    }
    setAttachOpen(false)
  }

  function grow(element: HTMLTextAreaElement) {
    element.style.height = '0px'
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`
  }

  if (!assistant) {
    return (
      <section className="page empty-page" id="main">
        <h1>עוד אין עוזר</h1>
        <p>ברגע אחד אפשר להקים אחד.</p>
      </section>
    )
  }

  const showPrompts = messages.length > 0 && messages.every((item) => item.role === 'assistant') && !streaming && !thinking
  const showNameChips = showPrompts && assistant.kind === 'personal'

  return (
    <section className="chat" id="main" aria-label={`שיחה עם ${assistant.name}`}>
      <h1 className="sr">שיחה עם {assistant.name}</h1>
      <header className="chat-head" style={{ ['--glow' as string]: paletteOf(assistant.palette).a }}>
        <div className="chat-id">
          <Avatar
            palette={assistant.palette}
            status={assistant.status}
            label={assistant.name}
            seed={assistant.id}
            kind={assistant.kind}
            mood={thinking || streaming ? 'think' : arrived ? 'arrive' : 'idle'}
          />
          <div>
            {renaming ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  dispatch({ type: 'rename', id: assistant.id, name: nameDraft })
                  setRenaming(false)
                  toast('השם עודכן')
                }}
              >
                <input
                  className="rename"
                  value={nameDraft}
                  maxLength={24}
                  autoFocus
                  aria-label="שם העוזר"
                  onChange={(event) => setNameDraft(event.target.value)}
                  onBlur={() => setRenaming(false)}
                />
              </form>
            ) : (
              <strong>{assistant.name}</strong>
            )}
            <span>
              {assistant.kind === 'business' ? 'שיחת ניסיון' : assistant.subtitle}
              {' · '}
              {assistant.status === 'sleeping' ? 'ישן' : 'פעיל'}
            </span>
          </div>
        </div>
        <div className="chat-tools">
          <button type="button" className="icon-btn" aria-label="חיפוש" onClick={() => window.dispatchEvent(new Event('justup-palette'))}>
            <Icon name="search" size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-pressed={assistant.status === 'sleeping'}
            aria-label={assistant.status === 'sleeping' ? 'להעיר' : 'להרדים'}
            onClick={() =>
              dispatch({
                type: 'status',
                id: assistant.id,
                status: assistant.status === 'sleeping' ? 'active' : 'sleeping',
              })
            }
          >
            <Icon name="moon" />
          </button>
          <button type="button" className="icon-btn" aria-expanded={menu} aria-label="עוד פעולות" onClick={() => setMenu((value) => !value)}>
            <Icon name="more" />
          </button>
          {menu ? (
            <div className="popover" role="menu">
              <button
                type="button"
                onClick={() => {
                  setNameDraft(assistant.name)
                  setRenaming(true)
                  setMenu(false)
                }}
              >
                שינוי שם
              </button>
              <p>סגנון</p>
              {TONES.map((tone) => (
                <button
                  type="button"
                  key={tone.id}
                  role="menuitemradio"
                  aria-checked={assistant.tone === tone.id}
                  onClick={() => {
                    dispatch({ type: 'tone', id: assistant.id, tone: tone.id as Tone })
                    setMenu(false)
                  }}
                >
                  {tone.title}
                  <small>{tone.blurb}</small>
                </button>
              ))}
              <button
                type="button"
                className="danger-text"
                onClick={() => {
                  setMenu(false)
                  void confirm({
                    title: 'לנקות את השיחה?',
                    body: 'ההודעות יימחקו מההדגמה הזאת. אפשר להתחיל מחדש מיד.',
                    confirm: 'ניקוי',
                    danger: true,
                  }).then((ok) => {
                    if (ok) dispatch({ type: 'clear-thread', assistantId: assistant.id })
                  })
                }}
              >
                ניקוי שיחה
              </button>
            </div>
          ) : null}
        </div>
      </header>
      {assistant.kind === 'business' ? <p className="trial-note">שיחת ניסיון עם הסוכן. הלקוחות לא רואים אותה.</p> : null}
      <div
        className="transcript"
        ref={scroller}
        onTouchStart={(event) => {
          touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
        }}
        onTouchEnd={(event) => {
          if (!touch.current || !assistant) return
          const dx = event.changedTouches[0].clientX - touch.current.x
          const dy = event.changedTouches[0].clientY - touch.current.y
          touch.current = null
          if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.4) return
          const list = state.assistants
          const index = list.findIndex((item) => item.id === assistant.id)
          const next = dx > 0 ? list[index - 1] : list[index + 1]
          if (!next) return
          dispatch({ type: 'active', id: next.id })
          toast(next.name)
        }}
        onScroll={(event) => {
          const el = event.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        <div className="thread">
          {messages.length ? <p className="day">היום</p> : null}
          {messages.map((message) => (
            <article key={message.id} className={cx('msg', message.role)}>
              {message.role === 'assistant' ? (
                <Avatar
                  palette={assistant.palette}
                  status="active"
                  size={32}
                  label=""
                  seed={assistant.id}
                  kind={assistant.kind}
                  mood={arrived && message.id === lastAssistantId ? 'arrive' : 'idle'}
                />
              ) : null}
              <div className={message.role === 'assistant' ? 'assist-body' : 'user-wrap'}>
                {message.attachment?.kind === 'image' && message.attachment.url ? (
                  <img className="shot" src={message.attachment.url} alt={message.attachment.name} />
                ) : null}
                {message.attachment?.kind === 'file' ? <div className="file-chip">{message.attachment.name}</div> : null}
                {message.role === 'user' ? (
                  <>
                    <p className="user-text">{message.text}</p>
                    <span className="receipt">
                      <Icon name="check" size={12} />
                      נקרא
                    </span>
                  </>
                ) : (
                  <Markdown text={message.text} />
                )}
                {message.card ? (
                  <aside className="draft-card">
                    <span>{message.card.meta}</span>
                    <strong>{message.card.title}</strong>
                    <p>{message.card.body}</p>
                    <button type="button" onClick={() => void copyMessage({ ...message, text: message.card?.body ?? '' })}>
                      <Icon name="copy" size={16} />
                      העתקה
                    </button>
                  </aside>
                ) : null}
                {message.role === 'assistant' ? (
                  <div className="msg-actions">
                    <button type="button" onClick={() => void copyMessage(message)}>
                      <Icon name="copy" size={15} />
                      העתקה
                    </button>
                    <button type="button" onClick={() => void retry()} disabled={streaming || thinking}>
                      <Icon name="refresh" size={15} />
                      שוב
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
          {veil ? (
            <div className="skeleton" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          ) : null}
          {thinking ? (
            <div className="thinking" role="status">
              <Avatar palette={assistant.palette} size={32} label="" live seed={assistant.id} kind={assistant.kind} mood="think" />
              <div className="shimmer" aria-label={`${assistant.name} חושב`}>
                <i />
                <i />
                <i />
              </div>
            </div>
          ) : null}
          {partial !== null ? (
            <article className="msg assistant streaming" aria-busy="true">
              <Avatar palette={assistant.palette} size={32} label="" live seed={assistant.id} kind={assistant.kind} mood="think" />
              <div className="stream-fade">
                <Markdown text={partial} />
                <span className="caret" />
              </div>
            </article>
          ) : null}
          {showNameChips ? (
            <div className="chips">
              <button type="button" onClick={() => void send(`${assistant.name} מתאים לי`)}>
                {assistant.name} מתאים
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch({ type: 'awaiting', value: true })
                  areaRef.current?.focus()
                }}
              >
                שם אחר
              </button>
            </div>
          ) : null}
          {showPrompts ? (
            <div className="prompts">
              {PROMPTS.map((prompt) => (
                <button key={prompt.id} type="button" onClick={() => void send(prompt.text)}>
                  {prompt.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      {messages.some((message) => message.role === 'user') ? (
        <div className="quick">
          {PROMPTS.map((prompt) => (
            <button key={prompt.id} type="button" disabled={streaming || thinking || blocked} onClick={() => void send(prompt.text)}>
              {prompt.label}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault()
          if (streaming) {
            stopRef.current = true
            return
          }
          void send()
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          const file = event.dataTransfer.files?.[0]
          if (file) onFile(file)
        }}
      >
        <div className="composer-box">
          {blocked ? (
            <p className="cap-note">
              הגעתם לתקרה של {assistant.name} החודש. אפשר להרחיב אותה במסך השימוש.
            </p>
          ) : null}
          {assistant.status === 'sleeping' && !blocked ? <p className="cap-note">{assistant.name} ישן. הודעה חדשה תעיר אותו.</p> : null}
          {attachment ? (
            <div className="pending-file">
              {attachment.kind === 'image' && attachment.url ? <img src={attachment.url} alt="" /> : <span>{attachment.name}</span>}
              <button type="button" aria-label="הסרת הקובץ" onClick={() => setAttachment(null)}>
                <Icon name="close" size={14} />
              </button>
            </div>
          ) : null}
          <div className="composer-row">
            <button type="button" className="icon-btn" aria-label="צירוף" aria-expanded={attachOpen} onClick={() => setAttachOpen((value) => !value)}>
              <Icon name="paperclip" />
            </button>
            {attachOpen ? (
              <div className="popover attach-pop">
                <button type="button" onClick={() => fileRef.current?.click()}>
                  <Icon name="image" size={16} />
                  תמונה או קובץ
                </button>
                <button type="button" onClick={() => setAttachment({ name: 'פתק-מהמקרר.svg', url: SAMPLE_NOTE, kind: 'image' })}>
                  <Icon name="spark" size={16} />
                  פתק לדוגמה
                </button>
              </div>
            ) : null}
            <label className="sr" htmlFor="composer">
              הודעה אל {assistant.name}
            </label>
            <textarea
              id="composer"
              ref={areaRef}
              rows={1}
              value={draft}
              placeholder={state.awaitingName ? 'איך לקרוא לי?' : blocked ? 'התקרה מלאה' : `כתבו ל${assistant.name}`}
              disabled={blocked}
              onChange={(event) => {
                setDraft(event.target.value)
                grow(event.target)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  if (streaming) stopRef.current = true
                  else void send()
                }
              }}
            />
            <button
              type="button"
              className={cx('icon-btn voice', listening && 'on')}
              aria-label="הקלטה לדוגמה"
              aria-pressed={listening}
              disabled={blocked || streaming}
              onClick={() => {
                if (listening) return
                setListening(true)
                toast('מקשיבים. זו הדגמה, בלי מיקרופון אמיתי.')
                window.setTimeout(() => {
                  setListening(false)
                  setDraft('תעזרו לי לסדר את היום')
                  areaRef.current?.focus()
                }, 1100)
              }}
            >
              <Icon name="mic" />
            </button>
            <button
              className={cx('send', (draft.trim() || attachment || streaming) && 'ready', streaming && 'stop')}
              type="submit"
              aria-label={streaming ? 'עצירת התשובה' : 'שליחה'}
              disabled={!streaming && blocked}
            >
              <Icon name={streaming ? 'stop' : 'arrowUp'} size={18} />
            </button>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onFile(file)
            event.target.value = ''
          }}
        />
      </form>
      <p className="sr" role="status">
        {announce}
      </p>
      {state.born && assistant ? (
        <div className="birth" role="status">
          <div className="birth-ring" aria-hidden="true" />
          <Avatar palette={assistant.palette} size={92} label="" live seed={assistant.id} kind={assistant.kind} />
          <strong>{assistant.name} כאן</strong>
          <span>אפשר לדבר</span>
        </div>
      ) : null}
    </section>
  )
}
