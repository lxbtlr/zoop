import { topicKey } from './narrow'
import type { Session, Topic, TopicPrefs } from './store'

/** Number of recent topics that get a column without user action. */
export const RECENT_TOPIC_COUNT = 12

export type StripEntry = Topic & { key: string; pinned: boolean; unread: number }

/**
 * The topic columns of one channel, left to right: pinned topics in the
 * user's order, then recent topics newest first. "Recent" means the
 * newest RECENT_TOPIC_COUNT topics, plus topics with unread messages, plus
 * topics that the user pulled in from the overview.
 */
export function computeStrip(session: Session | undefined, streamId: number, prefs: TopicPrefs): StripEntry[] {
  const topics = session?.topics[streamId]?.list ?? []
  const unread = session?.unread[streamId] ?? {}
  const byKey = new Map(topics.map((t) => [topicKey(t.name), t]))
  const entry = (t: Topic, pinned: boolean): StripEntry => {
    const key = topicKey(t.name)
    return { ...t, key, pinned, unread: unread[key]?.length ?? 0 }
  }

  const pinnedSet = new Set(prefs.pinned)
  const hidden = new Set(prefs.hidden)
  const pulled = new Set(prefs.pulled)

  const out: StripEntry[] = []
  for (const key of prefs.pinned) {
    const t = byKey.get(key)
    if (t) out.push(entry(t, true))
  }

  let recent = 0
  for (const t of topics) {
    const key = topicKey(t.name)
    if (pinnedSet.has(key) || hidden.has(key)) continue
    const isRecent = recent < RECENT_TOPIC_COUNT
    if (isRecent) recent++
    if (isRecent || pulled.has(key) || unread[key]?.length) out.push(entry(t, false))
  }
  return out
}

/** Every topic of a channel, with its place in the strip, for the overview. */
export function allTopics(session: Session | undefined, streamId: number, prefs: TopicPrefs) {
  const strip = computeStrip(session, streamId, prefs)
  const inStrip = new Set(strip.map((e) => e.key))
  const hidden = new Set(prefs.hidden)
  const unread = session?.unread[streamId] ?? {}
  const rest = (session?.topics[streamId]?.list ?? [])
    .map((t) => ({ ...t, key: topicKey(t.name), pinned: false, unread: unread[topicKey(t.name)]?.length ?? 0 }))
    .filter((t) => !inStrip.has(t.key))
  return {
    pinned: strip.filter((e) => e.pinned),
    recent: strip.filter((e) => !e.pinned),
    other: rest.filter((t) => !hidden.has(t.key)),
    hidden: rest.filter((t) => hidden.has(t.key)),
  }
}
