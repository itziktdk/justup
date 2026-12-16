export type PaletteId = 'blue' | 'violet' | 'teal' | 'amber' | 'rose' | 'ink'
export type Tone = 'warm' | 'direct' | 'calm' | 'sharp'
export type SkillId = 'search' | 'calendar' | 'docs' | 'tables' | 'mail'
export type Kind = 'personal' | 'business'
export type Status = 'active' | 'sleeping'
export type Theme = 'light' | 'dark' | 'system'
export type Motion = 'system' | 'reduce'
export type Plan = 'personal' | 'business'
export type LeadStatus = 'new' | 'talk' | 'offer' | 'won'
export type TelegramStatus = 'idle' | 'validating' | 'connected'
export type TelegramSyncState = 'pending' | 'synced' | 'error' | ''

export type Assistant = {
  id: string
  name: string
  personaId: string
  persona: string
  palette: PaletteId
  tone: Tone
  skills: SkillId[]
  status: Status
  kind: Kind
  subtitle: string
}

export type Card = { title: string; body: string; meta: string }

export type Attachment = { name: string; url?: string; kind: 'image' | 'file' }

export type Message = {
  id: string
  assistantId: string
  role: 'user' | 'assistant'
  text: string
  card?: Card
  attachment?: Attachment
}

export type Telegram = {
  status: TelegramStatus
  masked: string
  bot: string
  syncState: TelegramSyncState
  lastMessageAt: string
  syncError: string
}

export type Lead = {
  id: string
  name: string
  company: string
  need: string
  status: LeadStatus
  heat: string
}

export type ThreadMsg = { id: string; role: 'customer' | 'agent'; text: string; time: string }

export type Thread = {
  id: string
  name: string
  company: string
  preview: string
  time: string
  unread: number
  tag: string
  messages: ThreadMsg[]
}

export type KbFile = { id: string; name: string; size: string; state: 'reading' | 'ready' }

export type Guardrail = { id: string; title: string; detail: string; on: boolean }

export type Usage = { used: number; cap: number }

export type State = {
  version: 1
  stage: 'new' | 'provisioning' | 'ready'
  demo: boolean
  born: boolean
  theme: Theme
  motion: Motion
  user: { firstName: string; email: string } | null
  plan: Plan
  assistants: Assistant[]
  activeId: string | null
  messages: Message[]
  usage: Record<string, Usage>
  greeted: Record<string, boolean>
  awaitingName: boolean
  telegram: Telegram
  threads: Thread[]
  leads: Lead[]
  files: KbFile[]
  guardrails: Guardrail[]
}
