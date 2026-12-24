import { useCallback, useSyncExternalStore } from 'react'
import { STORAGE_KEYS } from '../lib/storageKeys'

/** How Spend's phone tab bar looks: the full-width bar, a floating glass pill, or a pill with a separate + */
export type NavStyle = 'classic' | 'pill' | 'split'

const NAV_STYLES: readonly NavStyle[] = ['classic', 'pill', 'split']

function read(): NavStyle {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.navStyle)
    if (v && (NAV_STYLES as readonly string[]).includes(v)) return v as NavStyle
  } catch {
    /* storage unavailable */
  }
  return 'split'
}

// One value for the app, so Settings and the tab bar change together
let current: NavStyle = read()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const snapshot = () => current

export function useNavStyle() {
  const navStyle = useSyncExternalStore(subscribe, snapshot)
  const setNavStyle = useCallback((s: NavStyle) => {
    current = s
    try {
      localStorage.setItem(STORAGE_KEYS.navStyle, s)
    } catch {
      /* storage unavailable */
    }
    listeners.forEach((fn) => fn())
  }, [])
  return { navStyle, setNavStyle }
}
