import { useEffect, useRef } from 'react'
import { Onboarding } from './screens/onboarding'
import { Shell } from './shell'
import { go, useRoute } from './route'
import { useStore } from './store'
import { ConfirmDialog, Toasts } from './ui'
import { CommandPalette } from './command'

const TITLES: Record<string, string> = {
  welcome: 'פתיחה',
  signup: 'התחלה',
  login: 'כניסה',
  provision: 'הקמה',
  chat: 'שיחה',
  assistants: 'עוזרים',
  new: 'עוזר חדש',
  channels: 'ערוצים',
  business: 'עסק',
  billing: 'שימוש',
  settings: 'הגדרות',
  more: 'עוד',
  gateway: 'AI Gateway',
  plugins: 'תוספים',
}

export function App() {
  const { state } = useStore()
  const route = useRoute()
  const first = useRef(true)

  useEffect(() => {
    if (location.hash) return
    if (state.stage === 'ready') go('/chat')
    else if (state.stage === 'provisioning') go('/provision')
    else go('/welcome')
    // Only the first empty hash should land somewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const open = new Set(['welcome', 'signup', 'login', 'provision'])
    if (state.stage !== 'ready' && !open.has(route.name)) go(state.stage === 'provisioning' ? '/provision' : '/welcome')
    if (state.stage === 'new' && route.name === 'provision') go('/signup')
    if (state.stage === 'ready' && (route.name === 'signup' || route.name === 'provision')) go('/chat')
  }, [route.name, state.stage])

  useEffect(() => {
    document.title = `JustUp · ${TITLES[route.name] ?? 'JustUp'}`
  }, [route.name])

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const heading = document.querySelector('#main h1') as HTMLElement | null
    if (!heading) return
    heading.tabIndex = -1
    heading.focus()
  }, [route.name, route.section])

  const bare = route.name === 'welcome' || route.name === 'signup' || route.name === 'login' || route.name === 'provision'

  return (
    <div className="app">
      <a className="skip" href="#main">
        דילוג לתוכן
      </a>
      {state.demo ? (
        <div className="demo-bar">
          <span className="demo-dot" aria-hidden="true" />
          הדגמה · אין חיבור אמיתי
        </div>
      ) : null}
      {bare ? <Onboarding route={route} /> : <Shell route={route} />}
      <Toasts />
      <ConfirmDialog />
      <CommandPalette />
    </div>
  )
}
