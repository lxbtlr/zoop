import { useEffect } from 'react'
import { focusColumnComposer, typingTarget } from '@/lib/column-focus'
import { useApp } from '@/state/store'

/** Elements that take typing themselves. */
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
/** Layers above the app: dialogs, the image viewer, menus. Typing there must not leave them. */
const LAYER = '[role="dialog"], [aria-modal="true"], [role="menu"]'

/**
 * Typing a character while no text field has focus types it into a
 * composer: the focused column's, or the leftmost one on screen. The
 * composer takes focus during the key press, so the character lands in it.
 * Space, Enter and other keys that are not characters keep their usual
 * meaning, and so do keys with a modifier.
 */
export function useTypeToFocus(): void {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
      // One character, except space, which scrolls the message list.
      if (e.key.length !== 1 || e.key === ' ') return
      const active = document.activeElement
      if (active?.closest(EDITABLE) || document.querySelector(LAYER)) return

      const state = useApp.getState()
      const accountId = state.activeAccountId
      const main = document.querySelector('main')
      if (!accountId || !main) return
      const key = typingTarget(state.focusedColumn[accountId] ?? null, main.getBoundingClientRect())
      if (key) focusColumnComposer(key)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
