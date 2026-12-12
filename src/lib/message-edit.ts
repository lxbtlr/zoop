import { create } from 'zustand'

/**
 * The message being edited in place, in one column. The same message can
 * show in two columns (a topic and a feed); `narrowKey` names the one
 * where the editor opens.
 */
export type MessageEdit = { accountId: string; messageId: number; narrowKey: string }

export const useMessageEdit = create<{ current: MessageEdit | null }>(() => ({ current: null }))

export function startEdit(edit: MessageEdit): void {
  useMessageEdit.setState({ current: edit })
}

export function stopEdit(): void {
  useMessageEdit.setState({ current: null })
}
