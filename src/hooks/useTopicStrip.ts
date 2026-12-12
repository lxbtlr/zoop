import { useMemo, useState } from 'react'
import { computeStrip, type StripEntry } from '@/state/strip'
import { emptyPrefs, useApp } from '@/state/store'

const NO_PREFS = emptyPrefs()

type Snapshot = { streamId: number; keys: string[] }

/**
 * The topic columns to display for a channel.
 *
 * While `frozen` is true (the user has focus or the pointer in the strip),
 * the recency order of unpinned columns stays as it was when the strip froze,
 * so that columns do not move under the user. Pinned columns follow user
 * actions at once. Columns that are new while frozen go in after the pinned
 * columns. Entry data (unread counts, names) stays live.
 */
export function useTopicStrip(accountId: string, streamId: number, frozen: boolean): StripEntry[] {
  const session = useApp((s) => s.sessions[accountId])
  const prefs = useApp((s) => s.topicPrefs[accountId]?.[streamId] ?? NO_PREFS)
  const computed = useMemo(() => computeStrip(session, streamId, prefs), [session, streamId, prefs])

  // Take the snapshot during render, when the frozen state changes.
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  if (frozen && snapshot?.streamId !== streamId) setSnapshot({ streamId, keys: computed.map((e) => e.key) })
  if (!frozen && snapshot) setSnapshot(null)

  return useMemo(() => {
    if (!frozen || snapshot?.streamId !== streamId) return computed
    const pinned = computed.filter((e) => e.pinned)
    const unpinned = new Map(computed.filter((e) => !e.pinned).map((e) => [e.key, e]))
    const kept = snapshot.keys.filter((k) => unpinned.has(k)).map((k) => unpinned.get(k)!)
    const known = new Set(snapshot.keys)
    const added = [...unpinned.values()].filter((e) => !known.has(e.key))
    return [...pinned, ...added, ...kept]
  }, [computed, frozen, snapshot, streamId])
}
