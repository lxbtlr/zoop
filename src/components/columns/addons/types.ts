import type { LucideIcon } from 'lucide-react'

export type FieldKeyEvent = React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>

/** What the composer gives the editor of an addon. */
export type AddonEditorProps<S> = {
  accountId: string
  state: S
  onChange: (update: (state: S) => S) => void
  /** Removes the addon, as the ✕ of its card does. */
  onRemove: () => void
  /** Keys of a field that the editor does not use: Enter sends, the arrows move between fields. */
  onFieldKeyDown: (e: FieldKeyEvent) => void
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void
  onFocus?: () => void
}

/**
 * A kind of addon: a card above the main field of the composer, with its own
 * editor and state, that turns into Zulip markdown when the message sends.
 * The text fields of an editor carry `data-field`, so that the arrows move
 * the caret through them.
 */
export type AddonKind<S = unknown> = {
  kind: string
  label: string
  description: string
  icon: LucideIcon
  /** Sends as a message of its own: Zulip makes a widget only of a whole message. */
  exclusive: boolean
  /** The state of a new addon, for the + menu. Without it, only actions add the addon. */
  create?: () => S
  /** An empty addon does not send. */
  isEmpty: (state: S) => boolean
  toMarkdown: (state: S) => string
  Editor: React.ComponentType<AddonEditorProps<S>>
}

/** Erases the state type, so that kinds of all states go in one list. */
export const defineAddon = <S>(kind: AddonKind<S>) => kind as unknown as AddonKind

/** A one-line field in an addon. */
export const ADDON_INPUT = 'block w-full min-w-0 bg-transparent text-[0.8125rem] leading-6 outline-none placeholder:text-muted-foreground/60'

/** Puts the caret at the end of row `index` of the rows marked `data-row` in `root`, after the next render. */
export function focusRow(root: HTMLElement | null, index: number) {
  requestAnimationFrame(() => {
    const el = root?.querySelectorAll<HTMLInputElement>('[data-row]')[index]
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  })
}

/** Enter without Shift, and not while an input method composes text. */
export const isEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing
