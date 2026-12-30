import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { BottomNav } from '../components/layout/BottomNav'
import { Sidebar } from './Sidebar'
import { Footer } from '../components/layout/Footer'
import { TestModeBanner } from '../components/layout/TestModeBanner'
import { NewVersionNotice } from '../components/layout/NewVersionNotice'
import { UnsavedNotice } from '../components/layout/UnsavedNotice'
import { FxMissingNotice } from '../components/layout/FxMissingNotice'
import { SettingsIcon, SearchIcon } from '../components/icons'
import { CommandPalette } from './CommandPalette'
import { openCommandPalette } from './commandPaletteEvents'
import { useData } from '../store/DataContext'
import { SEARCH_SHORTCUT } from '../lib/shortcut'
import { ModeSwitcher } from '../modules/spend/ModeSwitcher'
import { useSpendSide } from '../hooks/side'
import { SIDE_ACTIVE } from '../components/tones'
import { QuickAddSheet } from '../modules/spend/QuickAddSheet'
import { SaveBurst } from '../components/ui/SaveBurst'
import { StreakCelebration } from '../modules/spend/StreakCelebration'
import { AdjustmentSheet } from '../modules/spend/AdjustmentSheet'
import { QuickAddLink } from '../modules/spend/QuickAddLink'
import { ImportSheet } from '../modules/spend/ImportSheet'
import { MatchStatementSheet } from '../modules/spend/MatchStatementSheet'
import { PayBillSheet } from '../modules/spend/PayBillSheet'
import { PayLoanSheet } from '../modules/spend/PayLoanSheet'
import { SpendBottomNav } from '../modules/spend/SpendBottomNav'
import { SheetsPaused } from '../modules/spend/SheetsPaused'

export function Layout({ children }: { children: ReactNode }) {
  const { user, dataReady, loadError, syncConflict, needsRefresh } = useData()
  const canEdit = dataReady && !loadError && !syncConflict && !needsRefresh
  const isTestMode = user?.id === 'test-user-local'
  const isSpend = useSpendSide()
  const side = SIDE_ACTIVE[isSpend ? 'spend' : 'invest']

  return (
    <div className={`min-h-dvh bg-transparent lg:dark:bg-canvas relative flex flex-col ${isTestMode ? 'is-test-mode pt-9' : ''}`}>
      {/* Global Command Palette */}
      <CommandPalette />

      {/* Test Mode Global Warning Banner */}
      <TestModeBanner />

      {/* Skip to main content (keyboard / screen reader) */}
      <a
        href="#main-content"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 ${isTestMode ? 'focus:top-12' : 'focus:top-4'} focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-[var(--shadow-lift)] focus:outline-none`}
      >
        Skip to content
      </a>

      {/* ── Desktop Sidebar (≥ lg) ── */}
      <Sidebar />

      {/* ── Mobile Top Brand Bar (< lg): always on screen while scrolling ── */}
      <div
        className={`sticky ${isTestMode ? 'top-9' : 'top-0'} z-20 flex items-center gap-2 border-b-2 ${side.line} bg-surface/75 px-4 sm:px-5 py-3 backdrop-blur-xl lg:hidden`}
      >
        <img src="/logo.png" alt="Spendiary Logo" className="h-7 w-7 sm:h-8 sm:w-8 object-contain shrink-0" />
        {/* Wordmark steps aside on very narrow phones so the mode switch never crowds Search / Settings */}
        <p className="hidden min-[380px]:block font-display text-base sm:text-lg font-extrabold tracking-tight leading-none text-ink -translate-y-[0.5px]">
          Spendiary
        </p>
        <div className="flex flex-1 justify-end mr-1 min-w-0">
          <ModeSwitcher size="sm" />
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Quick search / command palette"
            title={`Search (${SEARCH_SHORTCUT})`}
            className="grid h-9 w-9 place-items-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors cursor-pointer"
          >
            <SearchIcon className="h-[18.5px] w-[18.5px]" />
          </button>
          {/* One Settings page for both sides; always opens at its menu */}
          <NavLink
            to="/settings"
            aria-label="Settings"
            title="Settings"
            className={({ isActive }) =>
              `grid h-9 w-9 place-items-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                isActive ? `${side.bg} ${side.text}` : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`
            }
          >
            <SettingsIcon className="h-[18.5px] w-[18.5px]" />
          </NavLink>
        </div>
      </div>

      {/* ── Single Main Content Viewport ── */}
      <main id="main-content" className="flex-1 lg:pl-64 transition-all duration-300">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10 py-6 sm:py-7 pb-28 lg:pb-7 flex flex-col min-h-[calc(100dvh-60px)] lg:min-h-dvh">
          <div className="flex-1">
            {canEdit && <UnsavedNotice />}
            <NewVersionNotice />
            <FxMissingNotice />
            {children}
          </div>
          <Footer />
        </div>
      </main>

      {/* ── Mobile Bottom Navigation (< lg) ── */}
      <div className="lg:hidden">
        {isSpend ? <SpendBottomNav /> : <BottomNav />}
      </div>

      {/* Spend sheets — Quick Add (+ button, sidebar, command palette) and card Pay bill (reminders).
          Only while the data is loaded: an entry added before then would be replaced when it arrives. */}
      {canEdit ? (
        <>
          <QuickAddSheet />
          <SaveBurst />
          <AdjustmentSheet />
          <QuickAddLink />
          <ImportSheet />
          <PayBillSheet />
          <MatchStatementSheet />
          <PayLoanSheet />
          <StreakCelebration />
        </>
      ) : (
        <SheetsPaused reason={loadError || syncConflict || needsRefresh ? 'problem' : 'loading'} />
      )}
    </div>
  )
}
