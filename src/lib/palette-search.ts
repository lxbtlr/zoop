import { topicKey } from '@/state/narrow'
import { dmTitle, topicPolicy, type Session } from '@/state/store'

// Matching for the command palette. An organization can have tens of
// thousands of topics and users, more than the palette can list, so these
// functions return only the best few matches.

/** 0: the text starts with the query; 1: a word in it does; 2: it holds the query; null: no match. */
function rank(text: string, q: string): number | null {
  const t = text.toLowerCase()
  const at = t.indexOf(q)
  if (at < 0) return null
  if (at === 0) return 0
  return /[\s\-_/.:(]/.test(t[at - 1]) ? 1 : 2
}

/** Best matches first; among equals, the most recent first. */
function best<T extends { rank: number; recency: number }>(items: T[], limit: number): T[] {
  return items.sort((a, b) => a.rank - b.rank || b.recency - a.recency).slice(0, limit)
}

export type TopicMatch = { streamId: number; name: string; key: string; maxId: number; unread: number }

/** Topics of subscribed channels whose names match: the loaded topic lists, and topics with unread messages. */
export function matchTopics(session: Session, query: string, limit = 20): TopicMatch[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: (TopicMatch & { rank: number; recency: number })[] = []
  for (const sub of Object.values(session.subscriptions)) {
    const streamId = sub.stream_id
    const unread = session.unread[streamId] ?? {}
    const seen = new Set<string>()
    const consider = (name: string, maxId: number) => {
      const key = topicKey(name)
      if (seen.has(key)) return
      seen.add(key)
      const r = rank(name, q)
      if (r === null || topicPolicy(session, streamId, key) === 1) return
      const count = unread[key]?.length ?? 0
      out.push({ streamId, name, key, maxId, unread: count, rank: r, recency: maxId })
    }
    for (const t of session.topics[streamId]?.list ?? []) consider(t.name, t.maxId)
    for (const [key, name] of Object.entries(session.topicNames[streamId] ?? {})) {
      const ids = unread[key]
      consider(name, ids?.length ? Math.max(...ids) : 0)
    }
  }
  return best(out, limit)
}

export type DmMatch = { key: string; userIds: number[]; title: string; unread: number }

/** DM conversations whose participants' names match. */
export function matchDms(session: Session, query: string, limit = 10): DmMatch[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: (DmMatch & { rank: number; recency: number })[] = []
  for (const [key, c] of Object.entries(session.dms)) {
    const title = dmTitle(session, c.userIds)
    const r = rank(title, q)
    if (r === null) continue
    out.push({ key, userIds: c.userIds, title, unread: session.unreadDm[key]?.length ?? 0, rank: r, recency: c.maxId })
  }
  return best(out, limit)
}

/** Active people, not bots, whose names or emails match, without the ones in `exclude`. */
export function matchPeople(session: Session, query: string, exclude: ReadonlySet<number>, limit = 8): number[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: { id: number; rank: number; recency: number }[] = []
  for (const u of Object.values(session.users)) {
    if (u.is_bot || u.is_active === false || u.user_id === session.userId || exclude.has(u.user_id)) continue
    const r = rank(u.full_name, q) ?? (u.email.toLowerCase().startsWith(q) ? 2 : null)
    if (r !== null) out.push({ id: u.user_id, rank: r, recency: 0 })
  }
  return best(out, limit).map((p) => p.id)
}
