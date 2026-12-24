import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PlusIcon } from '../icons'
import type { NavStyle } from '../../hooks/useNavStyle'
import type { NavSubItem } from './nav'

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand'

/** The active tab's colours: its side's text and soft tint (SIDE_ACTIVE in tones.ts) */
export interface TabTone {
  text: string
  bg: string
}

/** One tab of the bar. Give `to` for a page link; leave it out for a button such as More (pass onClick). */
export type TabSpec = {
  key: string
  label: string
  short: string
  icon: NavSubItem['icon']
  active: boolean
  to?: string
  onClick?: () => void
  badge?: number
  badgeLabel?: string
  extra?: Record<string, string | boolean | undefined>
}

interface BarProps {
  tabs: TabSpec[]
  tone: TabTone
  /** Shows the round + (Spend's Quick add). Invest has none. */
  onAdd?: () => void
  addLabel?: string
}

function Badge({ count, className }: { count: number; className: string }) {
  return (
    <span className={`absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-xs font-bold text-white shadow-xs ring-2 ring-surface ${className}`}>
      {count}
    </span>
  )
}

/** Renders a tab as a Link or a button with the same look */
function TabShell({ tab, className, children }: { tab: TabSpec; className: string; children: ReactNode }) {
  const badge = tab.badge ?? 0
  const label = badge > 0 ? `${tab.label}, ${badge} ${tab.badgeLabel ?? 'to review'}` : tab.label
  if (tab.to) {
    return (
      <Link to={tab.to} aria-label={label} aria-current={tab.active ? 'page' : undefined} className={className}>
        {children}
      </Link>
    )
  }
  return (
    <button type="button" onClick={tab.onClick} aria-label={label} className={`${className} cursor-pointer`} {...tab.extra}>
      {children}
    </button>
  )
}

function AddButton({ onClick, label, className }: { onClick: () => void; label: string; className: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`grid place-items-center rounded-full bg-primary text-white shadow-[var(--shadow-lift)] transition-transform duration-200 cursor-pointer ${className}`}
    >
      <PlusIcon className="h-6 w-6" strokeWidth={2.4} />
    </button>
  )
}

/* ── Classic: full-width bar, raised + in the middle when there is one ───── */
function ClassicBar({ tabs, tone, onAdd, addLabel = 'Add' }: BarProps) {
  const cls = `group relative flex flex-1 flex-col items-center gap-0.5 px-1 pb-1 pt-1.5 text-xs font-semibold transition-colors duration-200 ${FOCUS} focus-visible:ring-inset min-h-[48px]`
  const tab = (t: TabSpec) => (
    <TabShell key={t.key} tab={t} className={`${cls} ${t.active ? tone.text : 'text-ink-muted'}`}>
      <span className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-all duration-200 ${t.active ? tone.bg : ''}`}>
        <t.icon className="h-5 w-5" strokeWidth={t.active ? 2 : 1.6} />
        {(t.badge ?? 0) > 0 && <Badge count={t.badge!} className="-top-0.5 -right-0.5" />}
      </span>
      {t.short}
    </TabShell>
  )
  const half = onAdd ? Math.ceil(tabs.length / 2) : tabs.length
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-surface/85 backdrop-blur-xl safe-bottom">
      <div className="flex items-stretch justify-around px-2">
        {tabs.slice(0, half).map(tab)}
        {onAdd && (
          <div className="flex flex-1 items-start justify-center">
            <AddButton onClick={onAdd} label={addLabel} className={`-mt-4 h-14 w-14 ring-4 ring-canvas active:scale-95 ${FOCUS}`} />
          </div>
        )}
        {tabs.slice(half).map(tab)}
      </div>
    </nav>
  )
}

/* ── Pill: floating glass pill, + inside when there is one, a capsule slides to the active tab ── */
function PillBar({ tabs, tone, onAdd, addLabel = 'Add' }: BarProps) {
  // Equal slots; the + takes the middle one. -1 hides the capsule (e.g. on Settings).
  const half = onAdd ? Math.ceil(tabs.length / 2) : tabs.length
  const slots = tabs.length + (onAdd ? 1 : 0)
  const i = tabs.findIndex((t) => t.active)
  const slot = i < 0 ? -1 : onAdd && i >= half ? i + 1 : i
  const cls = `group relative z-10 flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-semibold transition-colors duration-200 ${FOCUS} focus-visible:ring-inset`
  const tab = (t: TabSpec) => (
    <TabShell key={t.key} tab={t} className={`${cls} ${t.active ? tone.text : 'text-ink-muted'}`}>
      <span className={`nav-tab-icon relative flex h-6 items-center justify-center ${t.active ? 'scale-110' : ''}`}>
        <t.icon className="h-[22px] w-[22px]" strokeWidth={t.active ? 2.2 : 1.7} />
        {(t.badge ?? 0) > 0 && <Badge count={t.badge!} className="-top-1.5 -right-2.5" />}
      </span>
      {t.short}
    </TabShell>
  )
  return (
    <nav className="nav-float fixed inset-x-3 z-40 mx-auto max-w-md">
      <div className="nav-glass relative flex items-center rounded-full p-1.5">
        <span
          aria-hidden="true"
          className={`nav-capsule pointer-events-none absolute inset-y-1.5 left-1.5 rounded-full ${tone.bg} ${slot < 0 ? 'opacity-0' : 'opacity-100'}`}
          style={{ width: `calc((100% - 0.75rem) / ${slots})`, transform: `translateX(${Math.max(slot, 0) * 100}%)` }}
        />
        {tabs.slice(0, half).map(tab)}
        {onAdd && (
          <div className="relative z-10 flex flex-1 items-center justify-center">
            <AddButton onClick={onAdd} label={addLabel} className={`h-12 w-12 active:scale-90 ${FOCUS} focus-visible:ring-offset-2`} />
          </div>
        )}
        {tabs.slice(half).map(tab)}
      </div>
    </nav>
  )
}

/* ── Split: glass pill (only the active tab shows its name, in a capsule of its side's colour), round + on the right when there is one ── */
function SplitBar({ tabs, tone, onAdd, addLabel = 'Add' }: BarProps) {
  const tab = (t: TabSpec) => (
    <TabShell
      key={t.key}
      tab={t}
      className={`nav-split-tab relative flex h-12 items-center justify-center rounded-full text-sm font-bold ${FOCUS} ${
        t.active ? `min-w-0 px-3.5 max-[350px]:px-2.5 ${tone.bg} ${tone.text}` : 'min-w-9 max-[350px]:min-w-8 flex-1 text-ink-faint'
      }`}
    >
      <span className="relative flex shrink-0">
        <t.icon className="h-[22px] w-[22px]" strokeWidth={t.active ? 2.2 : 1.8} />
        {(t.badge ?? 0) > 0 && <Badge count={t.badge!} className="-top-2 -right-2.5" />}
      </span>
      <span className={`nav-split-label overflow-hidden whitespace-nowrap ${t.active ? 'ml-2 max-w-24 opacity-100 max-[350px]:ml-1' : 'max-w-0 opacity-0'}`}>{t.short}</span>
    </TabShell>
  )
  return (
    <nav className="nav-float fixed inset-x-3 z-40 mx-auto flex max-w-md items-center gap-2">
      {/* The pill always fills the space left of the +, whatever the active tab's name, so the + never moves */}
      <div className="nav-glass flex min-w-0 flex-1 items-center gap-0.5 rounded-full p-1.5">{tabs.map(tab)}</div>
      {onAdd && <AddButton onClick={onAdd} label={addLabel} className={`h-[60px] w-[60px] shrink-0 active:scale-90 ${FOCUS} focus-visible:ring-offset-2`} />}
    </nav>
  )
}

const BARS: Record<NavStyle, (p: BarProps) => ReactNode> = { classic: ClassicBar, pill: PillBar, split: SplitBar }

/** The phone tab bar for either side, in the look picked in Settings → Appearance → Tab bar */
export function TabBar({ look, ...props }: BarProps & { look: NavStyle }) {
  const Bar = BARS[look]
  return <Bar {...props} />
}
