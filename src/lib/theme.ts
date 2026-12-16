import { useEffect, useSyncExternalStore } from 'react'
import { platform } from '@/platform'
import { useApp, type ThemeSetting } from '@/state/store'

/**
 * Light and dark colors. The `dark` class on the root element selects the
 * dark tokens in index.css; without it, the light tokens apply.
 *
 * The saved app state loads after the first paint, so a copy of the setting
 * is also in localStorage: `applyStartTheme` reads it before the first paint.
 */

const STORAGE_KEY = 'zoop-theme'
const SYSTEM_DARK = window.matchMedia('(prefers-color-scheme: dark)')

function resolve(setting: ThemeSetting, systemDark: boolean): 'light' | 'dark' {
  return setting === 'system' ? (systemDark ? 'dark' : 'light') : setting
}

function apply(theme: 'light' | 'dark'): void {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  // The browser's own chrome (address bar, installed app title bar) takes the shell color.
  const shell = getComputedStyle(root).getPropertyValue('--shell').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', shell)
}

function readStartSetting(): ThemeSetting {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** Sets the colors from the last saved setting. Call before the first render. */
export function applyStartTheme(): void {
  apply(resolve(readStartSetting(), SYSTEM_DARK.matches))
}

function subscribeSystem(onChange: () => void): () => void {
  SYSTEM_DARK.addEventListener('change', onChange)
  return () => SYSTEM_DARK.removeEventListener('change', onChange)
}

/** The colors in use now: the setting, with `system` resolved. */
export function useResolvedTheme(): 'light' | 'dark' {
  const setting = useApp((s) => s.theme)
  const systemDark = useSyncExternalStore(subscribeSystem, () => SYSTEM_DARK.matches)
  return resolve(setting, systemDark)
}

/** Keeps the page and the window at the user's theme setting. */
export function useTheme(): void {
  const setting = useApp((s) => s.theme)
  const hydrated = useApp((s) => s.hydrated)
  const theme = useResolvedTheme()
  useEffect(() => {
    // Before the saved state loads, the store holds the default setting.
    if (!hydrated) return
    apply(theme)
    localStorage.setItem(STORAGE_KEY, setting)
    // The window follows the system itself, so the webview sees system changes.
    platform.setWindowTheme(setting === 'system' ? null : setting)
  }, [hydrated, setting, theme])
}
