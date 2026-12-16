import { useEffect, useState } from 'react'
import type { BusinessSection } from './route-types'

export type { BusinessSection }

export type RouteName =
  | 'welcome'
  | 'signup'
  | 'login'
  | 'provision'
  | 'chat'
  | 'assistants'
  | 'new'
  | 'channels'
  | 'business'
  | 'billing'
  | 'settings'
  | 'more'
  | 'gateway'
  | 'plugins'

export type Route = {
  name: RouteName
  section: BusinessSection
  kind: 'personal' | 'business'
}

const NAMES = new Set<RouteName>([
  'welcome',
  'signup',
  'login',
  'provision',
  'chat',
  'assistants',
  'new',
  'channels',
  'business',
  'billing',
  'settings',
  'more',
  'gateway',
  'plugins',
])

const SECTIONS = new Set<BusinessSection>(['inbox', 'leads', 'analytics', 'knowledge', 'guardrails'])

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/'
  const [path, query = ''] = raw.split('?')
  const parts = path.split('/').filter(Boolean)
  const q = new URLSearchParams(query)
  const name = (parts[0] as RouteName) || 'welcome'
  const safe = NAMES.has(name) ? name : 'chat'
  const section = SECTIONS.has(parts[1] as BusinessSection) ? (parts[1] as BusinessSection) : 'inbox'
  const kind = q.get('kind') === 'business' ? 'business' : 'personal'
  return { name: safe, section, kind }
}

export function go(path: string) {
  const next = path.startsWith('#') ? path : `#${path.startsWith('/') ? path : `/${path}`}`
  if (location.hash === next) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  location.hash = next
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return route
}
