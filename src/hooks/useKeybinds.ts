import { useEffect } from 'react'
import { focusColumnComposer, getDisplayedOrder } from '@/lib/column-focus'
import { hasMod } from '@/lib/platform'
import { focusTopic, moveStreamSelection, pinTopic, reorderPinned, switchAccount } from '@/state/actions'
import { setApp, useApp } from '@/state/store'
import { sortSubscriptions } from '@/state/subscriptions'

/**
 * App-wide shortcuts:
 * - Mod+←/→        focus the previous or next topic column
 * - Mod+Shift+←/→  move the focused column (pins it if it is not pinned)
 * - Mod+Alt+↑/↓    previous or next channel
 * - Mod+E          topic overview
 * - Mod+K          go to a channel
 * - Mod+1…9        switch organization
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
          const subs = sortSubscriptions(state.sessions[accountId]?.subscriptions ?? {})
          moveStreamSelection(
            accountId,
            subs.map((s) => s.stream_id),
            e.key === 'ArrowUp' ? -1 : 1,
          )
        }
        return
      }

      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && accountId && !state.overviewOpen) {
        e.preventDefault()
        const delta = e.key === 'ArrowLeft' ? -1 : 1
        if (e.shiftKey) moveFocusedColumn(accountId, delta)
        else moveColumnFocus(accountId, delta)
        return
      }

      if (e.code === 'KeyE' && !e.shiftKey) {
        e.preventDefault()
        setApp((s) => void (s.overviewOpen = !s.overviewOpen))
        return
      }

      if (e.code === 'KeyK' && !e.shiftKey) {
        e.preventDefault()
        setApp((s) => void (s.channelPickerOpen = !s.channelPickerOpen))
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
  const current = order.indexOf(useApp.getState().focusedTopic[accountId] ?? '')
  const next = current < 0 ? 0 : Math.max(0, Math.min(order.length - 1, current + delta))
  focusTopic(accountId, order[next])
  focusColumnComposer(order[next])
}

/** Moves the focused column among the pinned columns. An unpinned column gets pinned last. */
function moveFocusedColumn(accountId: string, delta: number): void {
  const state = useApp.getState()
  const key = state.focusedTopic[accountId]
  const streamId = state.activeStream[accountId]
  if (!key || streamId == null) return
  const pinned = state.topicPrefs[accountId]?.[streamId]?.pinned ?? []
  const from = pinned.indexOf(key)

  if (from < 0) {
    if (delta < 0) pinTopic(accountId, key)
  } else {
    const to = from + delta
    if (to < 0 || to >= pinned.length) return
    const next = [...pinned]
    next.splice(from, 1)
    next.splice(to, 0, key)
    reorderPinned(accountId, next)
  }
  requestAnimationFrame(() => focusColumnComposer(key))
}
