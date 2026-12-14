import { create } from 'zustand'

/**
 * The messages selected in one column. While a selection exists, a click on
 * a message of that column adds or removes it, and the column's composer
 * shows the actions for the selection.
 */
export type MessageSelection = {
  accountId: string
  narrowKey: string
  /** Selected message ids, ascending. */
  ids: number[]
  /** The message that a Shift-click selects from. */
  anchor: number
}

export const useMessageSelect = create<{ current: MessageSelection | null }>(() => ({ current: null }))

export function startSelect(accountId: string, narrowKey: string, messageId: number): void {
  useMessageSelect.setState({ current: { accountId, narrowKey, ids: [messageId], anchor: messageId } })
}

export function stopSelect(): void {
  useMessageSelect.setState({ current: null })
}

/**
 * Adds a message to the selection or removes it. With `range` (the ids of
 * the column, ascending), selects all messages from the anchor to it.
 */
export function toggleSelect(messageId: number, range?: number[]): void {
  const cur = useMessageSelect.getState().current
  if (!cur) return
  let ids: number[]
  if (range) {
    const lo = Math.min(cur.anchor, messageId)
    const hi = Math.max(cur.anchor, messageId)
    ids = [...new Set([...cur.ids, ...range.filter((id) => id >= lo && id <= hi)])]
  } else if (cur.ids.includes(messageId)) {
    ids = cur.ids.filter((id) => id !== messageId)
  } else {
    ids = [...cur.ids, messageId]
  }
  if (ids.length === 0) return stopSelect()
  useMessageSelect.setState({ current: { ...cur, ids: ids.sort((a, b) => a - b), anchor: messageId } })
}

/** Removes ids that are no longer in the column, for example after a move. */
export function pruneSelect(present: Set<number>): void {
  const cur = useMessageSelect.getState().current
  if (!cur) return
  const ids = cur.ids.filter((id) => present.has(id))
  if (ids.length === cur.ids.length) return
  if (ids.length === 0) stopSelect()
  else useMessageSelect.setState({ current: { ...cur, ids } })
}
