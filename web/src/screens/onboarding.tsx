import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { boot } from '../boot'
import { Wordmark } from '../brand'
import { go, type Route } from '../route'
import { useStore } from '../store'
import { Icon } from '../icons'
import { Avatar } from '../ui'

const STAGES = ['מקום פרטי נפתח', 'OpenClaw עולה', 'העוזר מקבל קול', 'אפשר לדבר']

export function Onboarding({ route }: { route: Route }) {
  if (route.name === 'signup') return <Signup />
  if (route.name === 'provision') return <Provision />
  return <Welcome />
}

const FEATURES = [
  { icon: 'chat' as const, title: 'עוזר אישי', body: 'כמה עוזרים, לכל אחד שיחה, שם ואופי. אתם מדברים. את השרת לא רואים.' },
  { icon: 'building' as const, title: 'סוכן לעסק', body: 'הלקוחות כותבים לסוכן. אתם רואים שיחות, לידים וגבולות במקום אחד.' },
  { icon: 'link' as const, title: 'ערוצים', body: 'Telegram דרך בוט שלכם ב־BotFather. WhatsApp מסומן בכנות: בקרוב.' },
  { icon: 'shield' as const, title: 'שקט ובידוד', body: 'OpenClaw רץ בסביבה שלכם. JustUp מנהלת. אין חשבון ענן שצריך לפתוח.' },
]

function Welcome() {
  const { state, dispatch } = useStore()
  const ready = state.stage === 'ready' && state.user
  const hero = useRef<HTMLDivElement>(null)
  const [tilt, setTilt] = useState({ x: 0, y: 0 })

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    if (document.documentElement.dataset.motion === 'reduce') return
    const box = hero.current?.getBoundingClientRect()
    if (!box) return
    setTilt({
      x: (event.clientX - box.left) / box.width - 0.5,
      y: (event.clientY - box.top) / box.height - 0.5,
    })
  }

  return (
    <section className="stage cinema" id="main">
      <div className="mesh" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <div className="cinema-hero">
        <Wordmark height={32} />
        <div className="orb-stage" ref={hero} onPointerMove={onPointer} onPointerLeave={() => setTilt({ x: 0, y: 0 })}>
          <div className="hero-mark" style={{ transform: `translate(${tilt.x * 6}px, ${tilt.y * 4}px)` }}>
            <Avatar palette="ink" size={148} label="" seed="justup-welcome" live dot={false} />
          </div>
        </div>
        <p className="eyebrow">אישי ועסק. מקום אחד.</p>
        <h1 className="display cinema-title">
          {ready ? (
            <>
              שלום, {state.user?.firstName}.
              <span>העוזר מחכה.</span>
            </>
          ) : (
            <>
              העוזר כבר כאן.
              <span>נשאר רק לדבר.</span>
            </>
          )}
        </h1>
        <p className="lead cinema-lead">
          <bdi>JustUp</bdi> מפעילה עוזר אישי על <bdi>OpenClaw</bdi> וגם סוכן שמדבר עם הלקוחות של העסק.
        </p>
        <div className="stage-actions cinema-actions">
          {ready ? (
            <button type="button" className="btn primary" onClick={() => go('/chat')}>
              חזרה לשיחה
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={() => go('/signup')}>
              מתחילים לדבר
            </button>
          )}
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              dispatch({ type: 'enter-demo' })
              go('/chat')
            }}
          >
            חשבון לדוגמה
          </button>
        </div>
        <DeviceMock />
        <p className="micro">הדגמה בלבד. לא נשלח דבר, ואין חיוב.</p>
      </div>
      <div className="feature-grid">
        {FEATURES.map((feature) => (
          <Reveal key={feature.title}>
            <article className="feature">
              <Icon name={feature.icon} size={22} />
              <h2>{feature.title}</h2>
              <p>{feature.body}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setShown(true)
    }, { threshold: 0.3 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className={shown ? 'reveal in' : 'reveal'}>
      {children}
    </div>
  )
}

function DeviceMock() {
  const user = 'יש לי יום עמוס. מאיפה מתחילים?'
  const reply = 'מדבר אחד. מה הכי חשוב שיקרה היום?'
  const [userText, setUserText] = useState('')
  const [replyText, setReplyText] = useState('')

  useEffect(() => {
    let stop = false
        const reduce = document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches
    async function run() {
      while (!stop) {
        setUserText('')
        setReplyText('')
        if (reduce) {
          setUserText(user)
          setReplyText(reply)
          await wait(2400)
          continue
        }
        for (let i = 1; i <= user.length; i += 1) {
          if (stop) return
          setUserText(user.slice(0, i))
          await wait(28)
        }
        await wait(400)
        for (let i = 1; i <= reply.length; i += 1) {
          if (stop) return
          setReplyText(reply.slice(0, i))
          await wait(32)
        }
        await wait(1800)
      }
    }
    void run()
    return () => {
      stop = true
    }
  }, [])

  return (
    <div className="device" aria-hidden="true">
      <div className="device-bar">
        <span />
        <bdi>JustUp</bdi>
      </div>
      <p className="device-user">{userText}</p>
      <div className="device-reply-row">
        <Avatar palette="ink" size={28} label="" seed="justup-welcome" dot={false} />
        <p className="device-reply">{replyText}</p>
      </div>
    </div>
  )
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function Signup() {
  const { dispatch } = useStore()
  const [firstName, setFirstName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const name = firstName.trim()
    const mail = email.trim()
    if (name.length < 2) {
      setError('צריך שם קצר, כדי שנדע איך לפנות.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setError('האימייל נראה חסר. למשל name@email.com')
      return
    }
    dispatch({ type: 'signup', firstName: name, email: mail })
    go('/provision')
  }

  return (
    <section className="stage" id="main">
      <form className="sheet" onSubmit={submit}>
        <button type="button" className="btn text back" onClick={() => go('/welcome')}>
          חזרה
        </button>
        <p className="eyebrow">פחות מדקה</p>
        <h1>רגע לפני<br />שהסביבה עולה</h1>
        <p className="lead left">שם ואימייל מספיקים. את השאר JustUp עושה.</p>
        <label className="field">
          <span>איך לפנות אליך</span>
          <input value={firstName} onChange={(event) => setFirstName(event.target.value)} autoComplete="given-name" maxLength={24} placeholder="השם הפרטי" />
        </label>
        <label className="field">
          <span>אימייל</span>
          <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" inputMode="email" dir="ltr" placeholder="name@email.com" />
        </label>
        {error ? <p className="field-error">{error}</p> : null}
        <button type="submit" className="btn primary wide">
          תקימו לי עוזר
        </button>
        <p className="micro">נשאר במכשיר הזה. אין חשבון אמיתי מאחורי ההדגמה.</p>
      </form>
    </section>
  )
}

function Provision() {
  const { state, dispatch } = useStore()
  const [step, setStep] = useState(boot.hold ? 2 : 0)
  const done = step >= STAGES.length - 1

  useEffect(() => {
    if (!state.user) go('/signup')
  }, [state.user])

  useEffect(() => {
    if (boot.hold || done) return
    const timer = window.setTimeout(() => setStep((value) => Math.min(STAGES.length - 1, value + 1)), step === 0 ? 900 : 1100)
    return () => window.clearTimeout(timer)
  }, [step, done])

  function finish() {
    dispatch({ type: 'provisioned' })
    go('/chat')
  }

  return (
    <section className="stage" id="main">
      <div className="stage-inner">
        <div className="orbit" aria-hidden="true">
          <span className="ring r1" />
          <span className="ring r2" />
          <span className="ring r3" />
          <Avatar palette="ink" size={112} label="העוזר החדש" seed="noam-new" live dot={false} />
        </div>
        <p className="eyebrow">סביבה מנוהלת של <bdi>OpenClaw</bdi></p>
        <h1 className="display tight">מכינים מקום שקט.</h1>
        <p className="lead"><bdi>JustUp</bdi> מקימה את הסביבה. אין צורך בחשבון ענן, ואין כאן מסך של שרת.</p>
        <ol className="provision" aria-label="הקמת הסביבה">
          {STAGES.map((label, index) => (
            <li key={label} className={index < step ? 'done' : index === step ? 'on' : ''}>
              <span className="mark">{index < step ? <Icon name="check" size={14} /> : index + 1}</span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <div className="stage-actions">
          <button type="button" className={done ? 'btn primary' : 'btn ghost'} onClick={finish}>
            {done ? 'לשיחה הראשונה' : 'דלגו לשיחה'}
          </button>
        </div>
      </div>
    </section>
  )
}
