import { narrowKey } from './narrow'
import { viewEntries } from './strip'
import { presenceOf, viewStreamId, type ColumnPrefs, type PresenceState, type Session, type ViewKey } from './store'

export type PeopleGroup = { id: 'conversation' | 'channel' | 'others'; title: string; userIds: number[] }

const PRESENCE_RANK: Record<PresenceState, number> = { active: 0, idle: 1, offline: 2 }

/** The people of a conversation: DM participants, or the senders of its loaded messages. */
function conversationPeople(session: Session, view: ViewKey, prefs: ColumnPrefs, columnKey: string | null): number[] {
  if (!columnKey) return []
  const entry = viewEntries(session, view, prefs).find((e) => e.key === columnKey)
  if (!entry) return []
  const n = entry.narrow
  if (n.kind === 'dm') return [...n.userIds, session.userId]
  if (n.kind !== 'stream') return []
  const ids = session.narrows[narrowKey(n)]?.ids ?? []
  return [...new Set(ids.map((id) => session.messages[id]?.sender_id).filter((id): id is number => id !== undefined))]
}

/**
 * The people list, grouped as the Zulip web app does: the focused
 * conversation, then the rest of the channel's subscribers, then everyone
 * else. Each group lists active, then idle, then offline people, by name.
 * Bots show only where they took part in the conversation.
 */
export function peopleGroups(
  session: Session,
  view: ViewKey,
  prefs: ColumnPrefs,
  focusedColumn: string | null,
): PeopleGroup[] {
  const isPerson = (id: number) => {
    const u = session.users[id]
    return !!u && u.is_active !== false
  }
  const sort = (ids: Iterable<number>) =>
    [...ids].filter(isPerson).sort((a, b) => {
      const rank = PRESENCE_RANK[presenceOf(session, a)] - PRESENCE_RANK[presenceOf(session, b)]
      return rank || session.users[a].full_name.localeCompare(session.users[b].full_name)
    })

  const seen = new Set<number>()
  const groups: PeopleGroup[] = []

  const conversation = conversationPeople(session, view, prefs, focusedColumn)
  if (conversation.length) {
    const ids = sort(conversation)
    ids.forEach((id) => seen.add(id))
    groups.push({ id: 'conversation', title: 'This conversation', userIds: ids })
  }

  const streamId = viewStreamId(view)
  const subscribers = streamId === null ? undefined : session.subscribers[streamId]
  if (subscribers) {
    const ids = sort(subscribers.filter((id) => !seen.has(id) && !session.users[id]?.is_bot))
    ids.forEach((id) => seen.add(id))
    if (ids.length) groups.push({ id: 'channel', title: 'This channel', userIds: ids })
  }

  const others = sort(
    Object.values(session.users)
      .filter((u) => !u.is_bot && !seen.has(u.user_id))
      .map((u) => u.user_id),
  )
  if (others.length) groups.push({ id: 'others', title: groups.length ? 'Others' : 'People', userIds: others })
  return groups
}
