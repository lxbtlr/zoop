import { useEffect } from 'react'
import { openPanel } from '@/components/panels/panel-store'
import { focusColumnComposer, getDisplayedOrder } from '@/lib/column-focus'
import { hasMod } from '@/lib/platform'
import {
  focusColumn,
  moveViewSelection,
  pinColumn,
  setCollapsed,
  setPinnedOrder,
  switchAccount,
} from '@/state/actions'
import { effectiveLayout, setApp, useApp } from '@/state/store'
import { viewOrder } from '@/state/subscriptions'

/**
 * App-wide shortcuts:
 * - Mod+←/→        focus the previous or next column
 * - Mod+Shift+←/→  move the focused column (pins it if it is not pinned)
 * - Mod+.          collapse the focused column
 * - Mod+Alt+↑/↓    previous or next channel (Direct messages come first)
 * - Mod+K, Mod+F   command palette: search, actions, go to a view
 * - Mod+1…9        switch organization
 * - Mod+,          settings
 * - Mod+\          toggle the left sidebar
 * - Mod+Shift+\    toggle the right sidebar
 */
export function useKeybinds(): void {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!hasMod(e)) return
      const state = useApp.getState()
      const accountId = state.activeAccountId

      if (e.altKey) {
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && accountId) {
          e.preventDefault()
          moveViewSelection(accountId, viewOrder(state.sessions[accountId]), e.key === 'ArrowUp' ? -1 : 1)
        }
        return
      }

      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && accountId) {
        e.preventDefault()
        const delta = e.key === 'ArrowLeft' ? -1 : 1
        if (e.shiftKey) moveFocusedColumn(accountId, delta)
        else moveColumnFocus(accountId, delta)
        return
      }

      if (e.code === 'Period' && !e.shiftKey && accountId && effectiveLayout(state, accountId) === 'columns') {
        const key = state.focusedColumn[accountId]
        if (key && getDisplayedOrder().includes(key)) {
          e.preventDefault()
          moveColumnFocus(accountId, 1)
          setCollapsed(accountId, key, true)
        }
        return
      }

      if ((e.code === 'KeyK' || e.code === 'KeyF') && !e.shiftKey) {
        e.preventDefault()
        setApp((s) => void (s.paletteOpen = !s.paletteOpen))
        return
      }

      if (e.code === 'Comma' && !e.shiftKey) {
        e.preventDefault()
        openPanel({ kind: 'settings', section: 'notifications' })
        return
      }

      if (e.code === 'Backslash') {
        e.preventDefault()
        setApp((s) => {
          if (e.shiftKey) s.rightSidebarOpen = !s.rightSidebarOpen
          else s.leftSidebarOpen = !s.leftSidebarOpen
        })
        return
      }

      if (/^Digit[1-9]$/.test(e.code) && !e.shiftKey) {
        const account = state.accounts[Number(e.code.slice(5)) - 1]
        if (account) {
          e.preventDefault()
          switchAccount(account.id)
        }
      }
    }

    // Capture phase, so that text fields do not consume the shortcuts first.
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])
}

function moveColumnFocus(accountId: string, delta: number): void {
  const order = getDisplayedOrder()
  if (order.length === 0) return
  const current = order.indexOf(useApp.getState().focusedColumn[accountId] ?? '')
  const next = current < 0 ? 0 : Math.max(0, Math.min(order.length - 1, current + delta))
  focusColumn(accountId, order[next])
  // In focus layout the column appears only after this render.
  requestAnimationFrame(() => focusColumnComposer(order[next]))
}

/** Moves the focused column among the pinned columns. An unpinned column gets pinned last. */
function moveFocusedColumn(accountId: string, delta: number): void {
  const state = useApp.getState()
  const key = state.focusedColumn[accountId]
  const view = state.activeView[accountId]
  if (!key || !view) return
  const pinned = state.columnPrefs[accountId]?.[view]?.pinned ?? []
  const from = pinned.indexOf(key)

  if (from < 0) {
    if (delta < 0) pinColumn(accountId, key)
  } else {
    const to = from + delta
    if (to < 0 || to >= pinned.length) return
    const next = [...pinned]
    next.splice(from, 1)
    next.splice(to, 0, key)
    setPinnedOrder(accountId, next)
  }
  requestAnimationFrame(() => focusColumnComposer(key))
}
