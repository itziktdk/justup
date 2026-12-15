import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { boot } from './boot'
import { apiConfigured } from './lib/api'
import { fetchMe } from './lib/auth-api'
import { blankState, demoState, freshReady, provisioningState } from './data'
import type { Assistant, KbFile, Message, Plan, State, Telegram, Theme, ThreadMsg, Tone } from './types'

const KEY = 'justup-v2'

export type Action =
  | { type: 'signup'; firstName: string; email: string }
  | { type: 'hydrate-account'; user: { id: string; firstName: string; email: string }; assistants: import('./lib/auth-api').ApiAssistant[] }
  | { type: 'set-account-id'; assistantId: string }
  | { type: 'provisioned' }
  | { type: 'enter-demo' }
  | { type: 'sign-out' }
  | { type: 'theme'; theme: Theme }
  | { type: 'motion'; motion: State['motion'] }
  | { type: 'plan'; plan: Plan }
  | { type: 'profile'; firstName: string }
  | { type: 'active'; id: string }
  | { type: 'status'; id: string; status: Assistant['status'] }
  | { type: 'rename'; id: string; name: string }
  | { type: 'tone'; id: string; tone: Tone }
  | { type: 'create'; assistant: Assistant }
  | { type: 'add-message'; message: Message }
  | { type: 'replace-thread'; assistantId: string; messages: Message[] }
  | { type: 'delete-message'; id: string }
  | { type: 'clear-thread'; assistantId: string }
  | { type: 'usage'; id: string; amount: number }
  | { type: 'cap'; id: string; cap: number }
  | { type: 'greeted'; id: string }
  | { type: 'awaiting'; value: boolean }
  | { type: 'telegram'; telegram: Telegram }
  | { type: 'guard'; id: string; on: boolean }
  | { type: 'add-file'; file: KbFile }
  | { type: 'file-ready'; id: string }
  | { type: 'remove-file'; id: string }
  | { type: 'thread-message'; threadId: string; message: ThreadMsg }
  | { type: 'read-thread'; id: string }
  | { type: 'lead'; id: string; status: State['leads'][number]['status'] }
  | { type: 'born-seen' }

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'signup':
      return {
        ...blankState(),
        theme: state.theme,
        motion: state.motion,
        stage: 'provisioning',
        demo: false,
        user: { firstName: action.firstName.trim(), email: action.email.trim() },
      }
    case 'hydrate-account': {
      const assistants = action.assistants.map((row) => ({
        id: row.id,
        name: row.name,
        personaId: row.personaId ?? 'personal',
        persona: row.persona ?? 'עוזר אישי',
        palette: (row.palette as Assistant['palette']) ?? 'blue',
        tone: (row.tone as Tone) ?? 'warm',
        skills: (row.skills as Assistant['skills']) ?? ['calendar', 'docs', 'mail'],
        status: (row.status === 'active' || row.status === 'ready' ? 'active' : row.status) as Assistant['status'],
        kind: (row.kind as Assistant['kind']) ?? 'personal',
        subtitle: row.subtitle ?? 'עוזר אישי',
      }))
      const stage =
        assistants.some((a) => a.status === 'active') || assistants.length === 0 ? 'ready' : 'provisioning'
      return {
        ...state,
        demo: false,
        stage,
        user: { firstName: action.user.firstName, email: action.user.email },
        assistants: assistants.length ? assistants : state.assistants,
        activeId: assistants[0]?.id ?? state.activeId,
        usage: assistants.reduce(
          (acc, a) => ({ ...acc, [a.id]: state.usage[a.id] ?? { used: 0, cap: 300000 } }),
          state.usage,
        ),
      }
    }
    case 'set-account-id':
      return {
        ...state,
        assistants: state.assistants.map((item) =>
          item.id === 'noam-new' ? { ...item, id: action.assistantId } : item,
        ),
        activeId: state.activeId === 'noam-new' ? action.assistantId : state.activeId,
        usage: state.usage['noam-new']
          ? { ...state.usage, [action.assistantId]: state.usage['noam-new'] }
          : state.usage,
        messages: state.messages.map((m) =>
          m.assistantId === 'noam-new' ? { ...m, assistantId: action.assistantId } : m,
        ),
      }
    case 'provisioned': {
      const assistant = state.assistants[0] ?? {
        id: 'noam-new',
        name: 'נועם',
        personaId: 'personal',
        persona: 'עוזר אישי',
        palette: 'blue' as const,
        tone: 'warm' as const,
        skills: ['calendar' as const, 'docs' as const, 'mail' as const],
        status: 'active' as const,
        kind: 'personal' as const,
        subtitle: 'עוזר אישי',
      }
      const assistants = state.assistants.length ? state.assistants : [assistant]
      return {
        ...state,
        stage: 'ready',
        born: true,
        assistants,
        activeId: state.activeId ?? assistants[0].id,
        usage: state.usage[assistants[0].id] ? state.usage : { ...state.usage, [assistants[0].id]: { used: 0, cap: 300000 } },
      }
    }
    case 'enter-demo':
      return { ...demoState(), theme: state.theme, motion: state.motion }
    case 'sign-out':
      return { ...blankState(), theme: state.theme, motion: state.motion, demo: false }
    case 'theme':
      return { ...state, theme: action.theme }
    case 'motion':
      return { ...state, motion: action.motion }
    case 'plan':
      return { ...state, plan: action.plan }
    case 'profile':
      return state.user ? { ...state, user: { ...state.user, firstName: action.firstName.trim() || state.user.firstName } } : state
    case 'active':
      return { ...state, activeId: action.id, awaitingName: false }
    case 'status':
      return { ...state, assistants: state.assistants.map((item) => (item.id === action.id ? { ...item, status: action.status } : item)) }
    case 'rename':
      return { ...state, assistants: state.assistants.map((item) => (item.id === action.id ? { ...item, name: action.name.trim() || item.name } : item)) }
    case 'tone':
      return { ...state, assistants: state.assistants.map((item) => (item.id === action.id ? { ...item, tone: action.tone } : item)) }
    case 'create':
      return {
        ...state,
        assistants: [...state.assistants, action.assistant],
        activeId: action.assistant.id,
        usage: { ...state.usage, [action.assistant.id]: { used: 0, cap: 300000 } },
        greeted: { ...state.greeted, [action.assistant.id]: false },
        awaitingName: false,
      }
    case 'add-message':
      return { ...state, messages: [...state.messages, action.message] }
    case 'replace-thread':
      return {
        ...state,
        messages: [
          ...state.messages.filter((item) => item.assistantId !== action.assistantId),
          ...action.messages,
        ],
      }
    case 'delete-message':
      return { ...state, messages: state.messages.filter((item) => item.id !== action.id) }
    case 'clear-thread':
      return { ...state, messages: state.messages.filter((item) => item.assistantId !== action.assistantId), greeted: { ...state.greeted, [action.assistantId]: true } }
    case 'usage': {
      const current = state.usage[action.id] ?? { used: 0, cap: 300000 }
      return { ...state, usage: { ...state.usage, [action.id]: { ...current, used: current.used + action.amount } } }
    }
    case 'cap': {
      const current = state.usage[action.id] ?? { used: 0, cap: 300000 }
      return { ...state, usage: { ...state.usage, [action.id]: { ...current, cap: action.cap } } }
    }
    case 'greeted':
      return { ...state, greeted: { ...state.greeted, [action.id]: true } }
    case 'awaiting':
      return { ...state, awaitingName: action.value }
    case 'telegram':
      return { ...state, telegram: action.telegram }
    case 'guard':
      return { ...state, guardrails: state.guardrails.map((item) => (item.id === action.id ? { ...item, on: action.on } : item)) }
    case 'add-file':
      return { ...state, files: [action.file, ...state.files] }
    case 'file-ready':
      return { ...state, files: state.files.map((item) => (item.id === action.id ? { ...item, state: 'ready' } : item)) }
    case 'remove-file':
      return { ...state, files: state.files.filter((item) => item.id !== action.id) }
    case 'thread-message':
      return {
        ...state,
        threads: state.threads.map((thread) =>
          thread.id === action.threadId
            ? { ...thread, messages: [...thread.messages, action.message], preview: action.message.text, time: 'עכשיו', unread: 0 }
            : thread,
        ),
      }
    case 'read-thread':
      return { ...state, threads: state.threads.map((thread) => (thread.id === action.id ? { ...thread, unread: 0 } : thread)) }
    case 'lead':
      return { ...state, leads: state.leads.map((lead) => (lead.id === action.id ? { ...lead, status: action.status } : lead)) }
    case 'born-seen':
      return { ...state, born: false }
    default:
      return state
  }
}

function readSaved(): State | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as State
    if (parsed.version !== 1 || !parsed.stage) return null
    return { ...parsed, born: false }
  } catch {
    return null
  }
}

function initial(): State {
  let state = readSaved() ?? blankState()
  if (boot.entry === 'demo') state = demoState()
  else if (boot.entry === 'fresh') state = freshReady()
  else if (boot.entry === 'provision') state = provisioningState()
  else if (boot.entry === 'welcome') state = { ...blankState(), theme: state.theme, motion: state.motion }
  if (boot.theme === 'light' || boot.theme === 'dark' || boot.theme === 'system') state = { ...state, theme: boot.theme }
  return state
}

function persistable(state: State): State {
  return {
    ...state,
    born: false,
    messages: state.messages.map((message) => {
      if (message.attachment?.url && message.attachment.url.length > 80_000) {
        return { ...message, attachment: { name: message.attachment.name, kind: 'file' } }
      }
      return message
    }),
  }
}

type Toast = { id: string; text: string; action?: { label: string; onClick: () => void } }
type ConfirmOpts = { title: string; body: string; confirm: string; danger?: boolean }
type Modal = ConfirmOpts & { resolve: (value: boolean) => void }

type Ctx = {
  state: State
  dispatch: (action: Action) => void
  toast: (text: string, action?: Toast['action']) => void
  confirm: (opts: ConfirmOpts) => Promise<boolean>
  toasts: Toast[]
  modal: Modal | null
  closeToast: (id: string) => void
  answer: (value: boolean) => void
}

const StoreContext = createContext<Ctx | null>(null)

export function Provider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reduce, undefined, initial)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [modal, setModal] = useState<Modal | null>(null)

  useEffect(() => {
    if (!state.demo) localStorage.setItem(KEY, JSON.stringify(persistable(state)))
  }, [state])

  useEffect(() => {
    if (!apiConfigured() || boot.entry) return
    void (async () => {
      try {
        const me = await fetchMe()
        if (me?.user) dispatch({ type: 'hydrate-account', user: me.user, assistants: me.assistants })
      } catch {
        // offline or API not ready
      }
    })()
  }, [])

  useEffect(() => {
    const apply = () => {
      const reduceMotion =
        state.motion === 'reduce' ||
        (state.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches)
      const dark =
        state.theme === 'dark' ||
        (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
      const root = document.documentElement
      root.dataset.theme = dark ? 'dark' : 'light'
      root.dataset.motion = reduceMotion ? 'reduce' : 'full'
      root.style.colorScheme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#070a12' : '#eef2f7')
    }
    apply()
    const themeQ = matchMedia('(prefers-color-scheme: dark)')
    const motionQ = matchMedia('(prefers-reduced-motion: reduce)')
    themeQ.addEventListener('change', apply)
    motionQ.addEventListener('change', apply)
    return () => {
      themeQ.removeEventListener('change', apply)
      motionQ.removeEventListener('change', apply)
    }
  }, [state.theme, state.motion])

  const api = useMemo<Ctx>(() => {
    return {
      state,
      dispatch,
      toasts,
      modal,
      toast: (text, action) => {
        const id = Math.random().toString(36).slice(2, 8)
        setToasts((list) => [...list.slice(-2), { id, text, action }])
        window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 3200)
      },
      closeToast: (id) => setToasts((list) => list.filter((item) => item.id !== id)),
      confirm: (opts) =>
        new Promise((resolve) => {
          setModal({ ...opts, resolve })
        }),
      answer: (value) => {
        setModal((current) => {
          current?.resolve(value)
          return null
        })
      },
    }
  }, [state, toasts, modal])

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

export function useStore() {
  const value = useContext(StoreContext)
  if (!value) throw new Error('missing store')
  return value
}

export function capped(state: State, id: string | null) {
  if (!id) return false
  const usage = state.usage[id]
  return Boolean(usage && usage.used >= usage.cap)
}
