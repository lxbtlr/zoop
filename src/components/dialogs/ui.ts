import { create } from 'zustand'
import type { EmojiEntry } from '@/state/emoji'

/** The open dialog, with the function that settles its promise. */
export type DialogRequest =
  | {
      type: 'prompt'
      title: string
      description?: string
      initial: string
      placeholder?: string
      multiline?: boolean
      submitLabel: string
      /** Loads the initial value, for example a message's Markdown source. */
      load?: () => Promise<string>
      resolve: (value: string | null) => void
    }
  | {
      type: 'confirm'
      title: string
      description?: string
      confirmLabel: string
      destructive?: boolean
      resolve: (ok: boolean) => void
    }
  | { type: 'emoji'; accountId: string; resolve: (emoji: EmojiEntry | null) => void }
  | {
      type: 'move'
      accountId: string
      streamId: number
      topic: string
      title?: string
      description?: string
      /** The channels it can move to. Without it, all subscribed channels. */
      channels?: number[]
      resolve: (to: { streamId: number; topic: string } | null) => void
    }

type Omit2<T> = T extends unknown ? Omit<T, 'resolve' | 'type'> : never

export const useDialog = create<{ request: DialogRequest | null }>(() => ({ request: null }))

function open<R>(type: DialogRequest['type'], opts: object): Promise<R> {
  return new Promise<R>((resolve) => {
    useDialog.setState({ request: { ...opts, type, resolve } as DialogRequest })
  })
}

/** Dialogs that actions await. Each returns null or false when the user cancels. */
export const ui = {
  prompt: (opts: Omit2<Extract<DialogRequest, { type: 'prompt' }>>) => open<string | null>('prompt', opts),
  confirm: (opts: Omit2<Extract<DialogRequest, { type: 'confirm' }>>) => open<boolean>('confirm', opts),
  pickEmoji: (accountId: string) => open<EmojiEntry | null>('emoji', { accountId }),
  moveTopic: (
    accountId: string,
    streamId: number,
    topic: string,
    opts?: { title?: string; description?: string; channels?: number[] },
  ) => open<{ streamId: number; topic: string } | null>('move', { accountId, streamId, topic, ...opts }),
}

/** Closes the open dialog with its "cancel" result. */
export function cancelDialog(): void {
  const r = useDialog.getState().request
  if (!r) return
  useDialog.setState({ request: null })
  if (r.type === 'confirm') r.resolve(false)
  else r.resolve(null)
}

export function settleDialog<T>(value: T): void {
  const r = useDialog.getState().request
  if (!r) return
  useDialog.setState({ request: null })
  ;(r.resolve as (v: T) => void)(value)
}
