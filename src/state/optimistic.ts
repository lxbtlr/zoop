import type { ZulipEvent } from '@/zulip/types'
import { applyEvent } from './events'
import { setApp, useApp } from './store'

// Optimistic updates. An action applies the event that the server will send
// for it, at once; event handling is idempotent, so the real event changes
// nothing when it arrives. When the request fails, the opposite event
// restores the earlier state.

/** A server event without its queue id. */
type LocalEvent = { type: string; op?: string; [key: string]: unknown }

export function applyLocally(accountId: string, event: LocalEvent): void {
  setApp((s) => {
    const session = s.sessions[accountId]
    if (session) applyEvent(session, { id: -1, ...event } as ZulipEvent)
  })
}

/** Applies `change`, runs `request`, and applies `undo` when the request fails. */
export async function optimistic(
  accountId: string,
  change: LocalEvent,
  undo: LocalEvent,
  request: () => Promise<unknown>,
): Promise<void> {
  applyLocally(accountId, change)
  try {
    await request()
  } catch (err) {
    applyLocally(accountId, undo)
    throw err
  }
}

/** Flags event for read state, with the details that unread tracking needs. */
export function readFlagEvent(accountId: string, ids: number[], op: 'add' | 'remove'): LocalEvent {
  const session = useApp.getState().sessions[accountId]
  const details: Record<string, unknown> = {}
  for (const id of ids) {
    const m = session?.messages[id]
    if (!m) continue
    details[id] =
      m.type === 'stream'
        ? { type: 'stream', stream_id: m.stream_id, topic: m.subject }
        : { type: 'private', user_ids: typeof m.display_recipient === 'string' ? [] : m.display_recipient.map((r) => r.id) }
  }
  return { type: 'update_message_flags', op, flag: 'read', messages: ids, message_details: details }
}
