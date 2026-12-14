import { useId, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Icon } from './icons'
import { useStore } from './store'
import type { PaletteId, Status } from './types'

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

const FLAT: Record<PaletteId, string> = {
  ink: '#00C96F',
  blue: '#2F80FF',
  amber: '#FF8A1F',
  rose: '#FF5C8A',
  violet: '#7A5CFF',
  teal: '#14C4B4',
}

const YELLOW = '#FFC21A'

function hashSeed(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry(seed: number) {
  let state = seed || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

const PERSONAL = ['star4', 'flower5', 'blob', 'pebble', 'trefoil', 'wobble'] as const
const BUSINESS = ['tile', 'gem', 'hex'] as const

function mute(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  const mix = (channel: number) => Math.round(channel * 0.34 + (0.3 * ((value >> 16) & 255) + 0.59 * ((value >> 8) & 255) + 0.11 * (value & 255)) * 0.66)
  const red = mix((value >> 16) & 255)
  const green = mix((value >> 8) & 255)
  const blue = mix(value & 255)
  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

function smoothLoop(points: number[][]) {
  const count = points.length
  let path = `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`
  for (let index = 0; index < count; index += 1) {
    const p0 = points[(index - 1 + count) % count]
    const p1 = points[index]
    const p2 = points[(index + 1) % count]
    const p3 = points[(index + 2) % count]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    path += `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`
  }
  return `${path}Z`
}

function polar(samples: number, radiusAt: (angle: number, index: number) => number, rotation: number) {
  const points = Array.from({ length: samples }, (_, index) => {
    const angle = (index / samples) * Math.PI * 2
    const radius = Math.max(17.5, Math.min(30, radiusAt(angle, index)))
    const theta = angle + rotation
    return [32 + Math.cos(theta) * radius, 32 + Math.sin(theta) * radius]
  })
  return smoothLoop(points)
}

function lobes(rand: () => number, count: number, valley: number, peak: number, pinch: number) {
  const depths = Array.from({ length: count }, () => 0.84 + rand() * 0.16)
  const samples = count * 12
  const noise = Array.from({ length: samples }, () => (rand() - 0.5) * 0.45)
  const rotation = (rand() - 0.35) * 0.7
  return polar(
    samples,
    (angle, index) => {
      const turn = ((angle / (Math.PI * 2)) * count) % count
      const slot = Math.floor(turn) % count
      const along = turn - Math.floor(turn)
      const bell = Math.sin(Math.PI * along) ** pinch
      return valley + (peak - valley) * depths[slot] * bell + noise[index]
    },
    rotation,
  )
}

function squircle(rand: () => number, power: number, rotation: number, radius: number) {
  const samples = 56
  const noise = Array.from({ length: samples }, () => (rand() - 0.5) * 0.35)
  return polar(
    samples,
    (angle, index) => {
      const cosine = Math.abs(Math.cos(angle))
      const sine = Math.abs(Math.sin(angle))
      return (cosine ** power + sine ** power) ** (-1 / power) * radius + noise[index]
    },
    rotation,
  )
}

function silhouette(rand: () => number, kind: 'personal' | 'business', token: string) {
  if (token === 'justup-welcome' || token === 'noam-new') return lobes(rand, 4, 19.5, 28, 0.62)
  if (kind === 'business') {
    const shape = BUSINESS[hashSeed(`${token}:cut`) % BUSINESS.length]
    if (shape === 'gem') return squircle(rand, 2.35, 0.72 + (rand() - 0.5) * 0.12, 23)
    if (shape === 'hex') return squircle(rand, 6, Math.PI / 6 + (rand() - 0.5) * 0.08, 23)
    return squircle(rand, 4.6, 0.18 + rand() * 0.2, 22.5)
  }
  const shape = PERSONAL[hashSeed(`${token}:cut`) % PERSONAL.length]
  if (shape === 'star4') return lobes(rand, 4, 19.5, 28, 0.62)
  if (shape === 'flower5') return lobes(rand, 5, 19, 28, 0.7)
  if (shape === 'trefoil') return lobes(rand, 3, 18.5, 28.5, 0.58)
  if (shape === 'pebble') return squircle(rand, 3.4, (rand() - 0.5) * 0.35, 23)
  if (shape === 'wobble') {
    const bumps = Array.from({ length: 5 }, () => (rand() - 0.5) * 2.6)
    return polar(42, (angle) => 24.5 + bumps.reduce((sum, bump, index) => sum + bump * Math.sin((index + 1) * angle + index), 0), rand() * 0.5)
  }
  const bumps = Array.from({ length: 4 }, () => (rand() - 0.5) * 3.4)
  return polar(40, (angle) => 24 + bumps.reduce((sum, bump, index) => sum + bump * Math.cos((index + 2) * angle), 0), rand())
}

type Mood = 'idle' | 'think' | 'arrive'
type Matrix = [number, number, number, number, number, number]

const jobs = new Set<(now: number) => void>()
let pumpId = 0

function pump(now: number) {
  jobs.forEach((job) => job(now))
  pumpId = jobs.size ? requestAnimationFrame(pump) : 0
}

function watch(job: (now: number) => void) {
  jobs.add(job)
  if (!pumpId) pumpId = requestAnimationFrame(pump)
  return () => {
    jobs.delete(job)
    if (!jobs.size && pumpId) {
      cancelAnimationFrame(pumpId)
      pumpId = 0
    }
  }
}

function multiply(left: Matrix, right: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = left
  const [a2, b2, c2, d2, e2, f2] = right
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ]
}

function translated(x: number, y: number): Matrix {
  return [1, 0, 0, 1, x, y]
}

function scaled(sx: number, sy: number): Matrix {
  return [sx, 0, 0, sy, 0, 0]
}

function rotated(degrees: number): Matrix {
  const radians = (degrees * Math.PI) / 180
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  return [cosine, sine, -sine, cosine, 0, 0]
}

function around(ox: number, oy: number, local: Matrix, hopX = 0, hopY = 0): Matrix {
  let matrix = translated(-ox, -oy)
  matrix = multiply(local, matrix)
  matrix = multiply(translated(ox, oy), matrix)
  return multiply(translated(hopX, hopY), matrix)
}

function paint(node: SVGGElement | null, matrix: Matrix) {
  if (!node) return
  node.setAttribute('transform', `matrix(${matrix.map((value) => value.toFixed(3)).join(' ')})`)
}

function smooth(value: number) {
  const t = Math.min(1, Math.max(0, value))
  return t * t * (3 - 2 * t)
}

function motionOff() {
  return document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches
}

const GAZE = [
  [0, 0],
  [-2.6, 0.2],
  [2.7, -0.3],
  [0.4, -2.5],
  [-1.8, -1.7],
  [2.1, 0.5],
]

export function Avatar({
  palette,
  status = 'active',
  size = 40,
  label,
  live = false,
  seed,
  kind = 'personal',
  dot = true,
  mood = 'idle',
}: {
  palette: PaletteId
  status?: Status
  size?: number
  label: string
  live?: boolean
  seed?: string
  kind?: 'personal' | 'business'
  dot?: boolean
  mood?: Mood
}) {
  const token = seed || `${palette}-${label}`
  const instance = useId()
  const rand = mulberry(hashSeed(`${token}:${kind}`))
  const base = token === 'justup-welcome' || token === 'noam-new' ? FLAT.ink : hashSeed(`${token}:sun`) % 7 === 0 ? YELLOW : (FLAT[palette] ?? FLAT.ink)
  const sleeping = status === 'sleeping'
  const awake = !sleeping && (live || status === 'active')
  const fill = sleeping ? mute(base) : base
  const rootRef = useRef<HTMLSpanElement>(null)
  const bodyRef = useRef<SVGGElement>(null)
  const eyesRef = useRef<SVGGElement>(null)
  const moodRef = useRef(mood)
  const hoverRef = useRef(false)
  moodRef.current = sleeping ? 'idle' : mood

  useLayoutEffect(() => {
    const root = rootRef.current
    const body = bodyRef.current
    const eyes = eyesRef.current
    if (!root || !body || !eyes) return
    const life = mulberry(hashSeed(`${token}:${instance}:life`))
    const side = life() < 0.5 ? -1 : 1
    const breathPeriod = 3.2 + life() * 1.6
    const breathPhase = life() * Math.PI * 2
    const sleepPeriod = 6.4 + life() * 1.8
    let blinkAt = performance.now() + life() * 3200
    let blinkStart = 0
    let blinking = false
    let doubleLeft = false
    let gaze = { x: 0, y: 0 }
    let gazeFrom = { x: 0, y: 0 }
    let gazeTo = { x: 0, y: 0 }
    let gazeStart = 0
    let gazeDur = 1
    let nextGaze = performance.now() + 600 + life() * 1800
    let seen = 'idle'
    let arriveAt = 0
    const rest = () => {
      paint(body, around(32, 54, scaled(1, 1)))
      paint(eyes, around(32, 26, rotated(sleeping ? 0 : -22)))
    }
    const frame = (now: number) => {
      if (motionOff()) {
        rest()
        return
      }
      const current = sleeping ? 'idle' : moodRef.current
      if (current === 'arrive' && seen !== 'arrive') arriveAt = now
      if (seen === 'think' && current !== 'think') {
        gazeFrom = { ...gaze }
        gazeTo = { x: 0, y: 0 }
        gazeStart = now
        gazeDur = 280
        nextGaze = now + 1100
      }
      seen = current
      const hover = hoverRef.current && current === 'idle'
      let blinkScale = 1
      if (!sleeping && current !== 'arrive') {
        if (!blinking && now >= blinkAt) {
          blinking = true
          blinkStart = now
        }
        if (blinking) {
          const progress = (now - blinkStart) / 120
          if (progress >= 1) {
            blinking = false
            blinkScale = 1
            if (doubleLeft) {
              doubleLeft = false
              blinkAt = now + 70
            } else if (life() < 0.22) {
              doubleLeft = true
              blinkAt = now + 90
            } else {
              blinkAt = now + 2500 + life() * 3500
            }
          } else {
            const trip = progress < 0.5 ? progress * 2 : (1 - progress) * 2
            blinkScale = 1 - 0.92 * Math.sin((trip * Math.PI) / 2)
          }
        }
      }
      if (current === 'think') {
        gaze.x += (side * 3.3 - gaze.x) * 0.14
        gaze.y += (-3.5 - gaze.y) * 0.14
      } else if (now < gazeStart + gazeDur) {
        const step = smooth((now - gazeStart) / gazeDur)
        gaze.x = gazeFrom.x + (gazeTo.x - gazeFrom.x) * step
        gaze.y = gazeFrom.y + (gazeTo.y - gazeFrom.y) * step
      } else if (!sleeping && current === 'idle' && now >= nextGaze) {
        gazeFrom = { ...gaze }
        const spot = life() < 0.42 ? [0, 0] : GAZE[Math.floor(life() * GAZE.length)]
        gazeTo = { x: spot[0], y: spot[1] }
        gazeStart = now
        gazeDur = 260 + life() * 80
        nextGaze = now + gazeDur + 520 + life() * 1500
      }
      const seconds = now / 1000
      let sx = 1
      let sy = 1
      let rot = 0
      let hop = 0
      if (sleeping) {
        const wave = Math.sin(seconds * ((Math.PI * 2) / sleepPeriod) + breathPhase)
        sx = 1 + wave * 0.008
        sy = 1 - wave * 0.01
      } else if (current === 'arrive') {
        const progress = Math.min(1, (now - arriveAt) / 600)
        if (progress < 0.42) {
          const step = smooth(progress / 0.42)
          hop = -7.5 * Math.sin(step * Math.PI)
          sx = 1 - 0.04 * step
          sy = 1 + 0.05 * step
        } else if (progress < 0.64) {
          hop = 0.8
          sx = 1.07
          sy = 0.93
        } else {
          const step = smooth((progress - 0.64) / 0.36)
          hop = 0.8 * (1 - step)
          sx = 1.07 + (1 - 1.07) * step
          sy = 0.93 + (1 - 0.93) * step
        }
      } else if (current === 'think') {
        const bob = Math.sin(seconds * 7.2 + breathPhase) * 1.3
        hop = bob
        rot = side * -6 + Math.sin(seconds * 3.4) * 1.2
        sx = 1.012
        sy = 0.988
      } else {
        const wave = Math.sin(seconds * ((Math.PI * 2) / breathPeriod) + breathPhase)
        sx = 1 + wave * 0.012
        sy = 1 - wave * 0.016
        rot = Math.sin(seconds * ((Math.PI * 2) / (breathPeriod * 1.35)) + breathPhase) * 1.15
        if (hover) {
          sx *= 1.06
          sy *= 0.92
        }
      }
      const eyeScale = hover && current === 'idle' && !blinking ? 1.42 : blinkScale
      const lookX = sleeping || current === 'arrive' ? 0 : gaze.x
      const lookY = sleeping || current === 'arrive' ? 0 : gaze.y
      paint(body, around(32, 54, multiply(rotated(rot), scaled(sx, sy)), 0, hop))
      paint(
        eyes,
        around(32, 26, multiply(scaled(1, eyeScale), rotated(sleeping || current === 'arrive' ? 0 : -22)), lookX, lookY),
      )
    }
    let stopJob = () => {}
    let shown = false
    const sync = () => {
      stopJob()
      stopJob = () => {}
      if (motionOff()) {
        rest()
        return
      }
      if (shown) stopJob = watch(frame)
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        shown = Boolean(entry?.isIntersecting)
        sync()
      },
      { rootMargin: '48px' },
    )
    observer.observe(root)
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    media.addEventListener('change', sync)
    const motionNode = document.documentElement
    const motionWatch = new MutationObserver(sync)
    motionWatch.observe(motionNode, { attributes: true, attributeFilter: ['data-motion'] })
    return () => {
      observer.disconnect()
      media.removeEventListener('change', sync)
      motionWatch.disconnect()
      stopJob()
    }
  }, [instance, sleeping, token])

  return (
    <span
      ref={rootRef}
      className={cx('avatar', sleeping && 'is-asleep', awake && 'is-awake', mood === 'think' && 'is-thinking')}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      onPointerEnter={() => {
        hoverRef.current = true
      }}
      onPointerLeave={() => {
        window.setTimeout(() => {
          hoverRef.current = false
        }, 140)
      }}
      onPointerDown={() => {
        hoverRef.current = true
      }}
      onPointerUp={() => {
        window.setTimeout(() => {
          hoverRef.current = false
        }, 160)
      }}
      onPointerCancel={() => {
        hoverRef.current = false
      }}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <g ref={bodyRef}>
          <path d={silhouette(rand, kind, token)} fill={fill} />
          <g ref={eyesRef}>
            {sleeping ? (
              <>
                <rect x="19" y="27.4" width="9" height="2.1" rx="1.05" fill="#fff" />
                <rect x="36" y="27.4" width="9" height="2.1" rx="1.05" fill="#fff" />
              </>
            ) : mood === 'arrive' ? (
              <>
                <path d="M18 28.2 Q23.5 22.4 29 28.2" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" />
                <path d="M35 28.2 Q40.5 22.4 46 28.2" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" />
              </>
            ) : (
              <>
                <rect x="18" y="23.6" width="11" height="5.2" rx="2.6" fill="#fff" />
                <rect x="35" y="23.6" width="11" height="5.2" rx="2.6" fill="#fff" />
              </>
            )}
          </g>
        </g>
      </svg>
      {sleeping ? <span className="zzz">zz</span> : null}
      {dot ? <i className={sleeping ? 'presence asleep' : 'presence'} /> : null}
    </span>
  )
}

export function Face({ palette, size = 72 }: { palette: PaletteId; size?: number }) {
  return <Avatar palette={palette} size={size} label="" />
}

export function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      className={cx('switch', on && 'on')}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  )
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round((value / Math.max(max, 1)) * 100)))
  return (
    <div
      className={cx('meter', pct >= 100 && 'hot', pct >= 75 && pct < 100 && 'warm')}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Toasts() {
  const { toasts, closeToast } = useStore()
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div className="toast" key={toast.id} role="status">
          <Icon name="check" size={16} />
          <span>{toast.text}</span>
          {toast.action ? (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick()
                closeToast(toast.id)
              }}
            >
              {toast.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  )
}

export function ConfirmDialog() {
  const { modal, answer } = useStore()
  if (!modal) return null
  return (
    <div className="modal-back" role="presentation" onMouseDown={() => answer(false)}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="modal-title">{modal.title}</h2>
        <p>{modal.body}</p>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={() => answer(false)}>
            ביטול
          </button>
          <button type="button" className={cx('btn', modal.danger ? 'danger' : 'primary')} onClick={() => answer(true)} autoFocus>
            {modal.confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

export function formatTokens(value: number) {
  return new Intl.NumberFormat('he-IL').format(value)
}

export const ringStyle = (pct: number): CSSProperties => {
  const turn = Math.max(0, Math.min(1, pct))
  return { ['--turn' as string]: String(turn) }
}
