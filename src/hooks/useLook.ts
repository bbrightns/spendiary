import { useCallback, useSyncExternalStore } from 'react'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { themeColor } from './useTheme'

/** The app's theme: Classic (the original look) or Mochi (pastel, rounder, playful). Light/dark is useTheme. */
export type Look = 'classic' | 'mochi'

const LOOKS: readonly Look[] = ['classic', 'mochi']

function read(): Look {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.look)
    if (v && (LOOKS as readonly string[]).includes(v)) return v as Look
  } catch {
    /* storage unavailable */
  }
  return 'classic'
}

/** Puts `look-mochi` on <html> (public/theme-init.js does the same before React loads) */
function applyLook(look: Look) {
  const root = document.documentElement
  root.classList.toggle('look-mochi', look === 'mochi')
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', themeColor(root.classList.contains('dark')))
}

// One value for the app, so Settings and every screen change together
let current: Look = read()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const snapshot = () => current

export function useLook() {
  const look = useSyncExternalStore(subscribe, snapshot)
  const setLook = useCallback((l: Look) => {
    current = l
    try {
      localStorage.setItem(STORAGE_KEYS.look, l)
    } catch {
      /* storage unavailable */
    }
    applyLook(l)
    listeners.forEach((fn) => fn())
  }, [])
  return { look, setLook }
}

/** Read without subscribing, for one-off checks (e.g. whether to play Mochi's save burst) */
export function isMochi(): boolean {
  return current === 'mochi'
}
