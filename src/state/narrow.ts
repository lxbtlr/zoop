import { parseSearch } from '@/lib/search'
import type { Message, Narrow } from '@/zulip/types'

/** A message feed that is not one conversation. */
export type FeedId = 'mentions' | 'starred' | `search:${string}`

/**
 * A message filter: a whole stream, one topic in a stream, one DM
 * conversation, or a feed. Zulip compares topic names without case, so keys
 * use `topicKey`.
 */
export type NarrowSpec =
  | { kind: 'stream'; streamId: number; topic?: string }
  /** `userIds`: the other participants, sorted. Empty for the DM with oneself. */
  | { kind: 'dm'; userIds: number[] }
  | { kind: 'feed'; feed: FeedId }

/** The current user, for narrows that refer to them. */
export type Self = { id: number; email: string }

/** Identity of a topic within its stream. */
export const topicKey = (topic: string) => topic.toLowerCase()

/** Identity of a DM conversation: the sorted ids of the other participants. */
export const dmKey = (userIds: number[]) => [...userIds].sort((a, b) => a - b).join(',')

export const parseDmKey = (key: string): number[] => (key === '' ? [] : key.split(',').map(Number))

export function narrowKey(n: NarrowSpec): string {
  if (n.kind === 'feed') return `feed:${n.feed}`
  if (n.kind === 'dm') return `dm:${dmKey(n.userIds)}`
  return n.topic === undefined ? `stream:${n.streamId}` : `stream:${n.streamId}/topic:${topicKey(n.topic)}`
}

export function parseNarrowKey(key: string): NarrowSpec {
  if (key.startsWith('feed:')) return { kind: 'feed', feed: key.slice(5) as FeedId }
  if (key.startsWith('dm:')) return { kind: 'dm', userIds: parseDmKey(key.slice(3)) }
  const m = /^stream:(\d+)(?:\/topic:(.*))?$/s.exec(key)
  if (!m) throw new Error(`Bad narrow key: ${key}`)
  return { kind: 'stream', streamId: Number(m[1]), topic: m[2] }
}

export function toApiNarrow(n: NarrowSpec, self: Self): Narrow {
  if (n.kind === 'feed') {
    if (n.feed === 'mentions') return [{ operator: 'is', operand: 'mentioned' }]
    if (n.feed === 'starred') return [{ operator: 'is', operand: 'starred' }]
    return parseSearch(n.feed.slice('search:'.length), self)
  }
  if (n.kind === 'dm') {
    return [{ operator: 'dm', operand: n.userIds.length ? n.userIds : [self.id] }]
  }
  // `stream` is the legacy name of `channel`; all supported servers accept it.
  const out: Narrow = [{ operator: 'stream', operand: n.streamId }]
  if (n.topic !== undefined) out.push({ operator: 'topic', operand: n.topic })
  return out
}

/** The other participants of a DM message, sorted. */
export function dmParticipants(m: Message, selfId: number): number[] {
  if (typeof m.display_recipient === 'string') return []
  return m.display_recipient
    .map((r) => r.id)
    .filter((id) => id !== selfId)
    .sort((a, b) => a - b)
}

const MENTION_FLAGS = ['mentioned', 'wildcard_mentioned', 'stream_wildcard_mentioned', 'topic_wildcard_mentioned']

export const isMention = (m: Message) => m.flags.some((f) => MENTION_FLAGS.includes(f))

/**
 * True when the message belongs to the narrow. Search feeds return false:
 * only the server can evaluate them, so new messages do not join them live.
 */
export function matchesNarrow(m: Message, n: NarrowSpec, selfId: number): boolean {
  if (n.kind === 'feed') {
    if (n.feed === 'mentions') return isMention(m)
    if (n.feed === 'starred') return m.flags.includes('starred')
    return false
  }
  if (n.kind === 'dm') {
    return m.type === 'private' && dmKey(dmParticipants(m, selfId)) === dmKey(n.userIds)
  }
  if (m.type !== 'stream' || m.stream_id !== n.streamId) return false
  return n.topic === undefined || topicKey(m.subject) === topicKey(n.topic)
}

// --- Conversations across channels ----------------------------------------------

/**
 * Key of one conversation in views that span channels: `t:<stream>:<topic key>`
 * for a topic, `d:<dm key>` for a DM conversation.
 */
export const topicConvKey = (streamId: number, topic: string) => `t:${streamId}:${topicKey(topic)}`
export const dmConvKey = (userIds: number[]) => `d:${dmKey(userIds)}`

export function convKeyOfMessage(m: Message, selfId: number): string {
  return m.type === 'stream' && m.stream_id !== undefined
    ? topicConvKey(m.stream_id, m.subject)
    : dmConvKey(dmParticipants(m, selfId))
}

/** The parts of a conversation key; topic keys are lower case. */
export function parseConvKey(key: string): { streamId: number; topicKey: string } | { userIds: number[] } | null {
  if (key.startsWith('d:')) return { userIds: parseDmKey(key.slice(2)) }
  const m = /^t:(\d+):(.*)$/s.exec(key)
  return m ? { streamId: Number(m[1]), topicKey: m[2] } : null
}

/** Inserts ids into a sorted id list, without duplicates. */
export function mergeIds(into: number[], ids: number[]): number[] {
  const set = new Set(into)
  for (const id of ids) set.add(id)
  return [...set].sort((a, b) => a - b)
}
