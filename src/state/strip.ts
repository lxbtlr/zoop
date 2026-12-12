import { dmKey, topicKey, type NarrowSpec } from './narrow'
import { dmTitle, viewStreamId, type ColumnPrefs, type Session, type ViewKey } from './store'

/** Number of recent columns that show without user action. */
export const RECENT_COLUMN_COUNT = 12

export type StripEntry = {
  /** Topic key or DM key. Unique within the view. */
  key: string
  title: string
  /** Newest message id; orders recent columns. */
  maxId: number
  unread: number
  pinned: boolean
  collapsed: boolean
  narrow: NarrowSpec
}

/** Every column candidate of a view, most recent first. */
export function viewEntries(session: Session | undefined, view: ViewKey, prefs: ColumnPrefs): StripEntry[] {
  const pinned = new Set(prefs.pinned)
  const collapsed = new Set(prefs.collapsed)
  const streamId = viewStreamId(view)

  if (streamId !== null) {
    const unread = session?.unread[streamId] ?? {}
    return (session?.topics[streamId]?.list ?? []).map((t) => {
      const key = topicKey(t.name)
      return {
        key,
        title: t.name,
        maxId: t.maxId,
        // Muted topics do not count as unread, as in Zulip.
        unread: session?.userTopics[streamId]?.[key] === 1 ? 0 : (unread[key]?.length ?? 0),
        pinned: pinned.has(key),
        collapsed: collapsed.has(key),
        narrow: { kind: 'stream', streamId, topic: t.name },
      }
    })
  }

  return Object.values(session?.dms ?? {})
    .map((c) => {
      const key = dmKey(c.userIds)
      return {
        key,
        title: dmTitle(session, c.userIds),
        maxId: c.maxId,
        unread: session?.unreadDm[key]?.length ?? 0,
        pinned: pinned.has(key),
        collapsed: collapsed.has(key),
        narrow: { kind: 'dm' as const, userIds: c.userIds },
      }
    })
    .sort((a, b) => b.maxId - a.maxId)
}

/**
 * The columns of one view, left to right: pinned columns in the user's
 * order, then recent columns newest first. "Recent" means the newest
 * RECENT_COLUMN_COUNT, plus columns with unread messages, plus columns that
 * the user opened explicitly.
 */
export function computeStrip(session: Session | undefined, view: ViewKey, prefs: ColumnPrefs): StripEntry[] {
  const entries = viewEntries(session, view, prefs)
  const byKey = new Map(entries.map((e) => [e.key, e]))
  const hidden = new Set(prefs.hidden)
  const pulled = new Set(prefs.pulled)

  const out: StripEntry[] = []
  for (const key of prefs.pinned) {
    const e = byKey.get(key)
    if (e) out.push(e)
  }
  const streamId = viewStreamId(view)
  const muted = (key: string) => streamId !== null && session?.userTopics[streamId]?.[key] === 1
  let recent = 0
  for (const e of entries) {
    if (e.pinned || hidden.has(e.key)) continue
    // Muted topics show only when the user opened them.
    if (muted(e.key)) {
      if (pulled.has(e.key)) out.push(e)
      continue
    }
    const isRecent = recent < RECENT_COLUMN_COUNT
    if (isRecent) recent++
    if (isRecent || pulled.has(e.key) || e.unread > 0) out.push(e)
  }
  return out
}
