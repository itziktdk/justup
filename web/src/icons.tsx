import type { LucideIcon } from 'lucide-react'
import {
  AppWindow,
  ArrowUp,
  BookOpen,
  Building2,
  ChartColumn,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Image,
  Inbox,
  Link2,
  LogOut,
  MessageCircle,
  Mic,
  Monitor,
  Moon,
  MoreHorizontal,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
  Globe2,
} from 'lucide-react'

export type IconName =
  | 'chat'
  | 'plus'
  | 'arrowUp'
  | 'stop'
  | 'paperclip'
  | 'copy'
  | 'refresh'
  | 'moon'
  | 'sun'
  | 'monitor'
  | 'sliders'
  | 'link'
  | 'chart'
  | 'people'
  | 'shield'
  | 'book'
  | 'spark'
  | 'check'
  | 'close'
  | 'chevron'
  | 'search'
  | 'image'
  | 'upload'
  | 'trash'
  | 'logout'
  | 'more'
  | 'inbox'
  | 'clock'
  | 'building'
  | 'back'
  | 'mic'
  | 'phone'
  | 'widget'
  | 'globe'

const ICONS: Record<IconName, LucideIcon> = {
  chat: MessageCircle,
  plus: Plus,
  arrowUp: ArrowUp,
  stop: Square,
  paperclip: Paperclip,
  copy: Copy,
  refresh: RefreshCw,
  moon: Moon,
  sun: Sun,
  monitor: Monitor,
  sliders: SlidersHorizontal,
  link: Link2,
  chart: ChartColumn,
  people: Users,
  shield: Shield,
  book: BookOpen,
  spark: Sparkles,
  check: Check,
  close: X,
  chevron: ChevronRight,
  search: Search,
  image: Image,
  upload: Upload,
  trash: Trash2,
  logout: LogOut,
  more: MoreHorizontal,
  inbox: Inbox,
  clock: Clock,
  building: Building2,
  back: ChevronRight,
  mic: Mic,
  phone: Smartphone,
  widget: AppWindow,
  globe: Globe2,
}

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const Glyph = ICONS[name]
  return <Glyph size={size} strokeWidth={1.75} aria-hidden />
}
