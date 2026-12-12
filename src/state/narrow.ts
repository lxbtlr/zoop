import type { Message, Narrow } from '@/zulip/types'

/**
 * A message filter: a whole stream, one topic in a stream, or one DM
 * conversation. Zulip compares topic names without case, so keys use
 * `topicKey`.
 */
export type NarrowSpec =
  | { kind: 'stream'; streamId: number; topic?: string }
  /** `userIds`: the other participants, sorted. Empty for the DM with oneself. */
  | { kind: 'dm'; userIds: number[] }

/** Identity of a topic within its stream. */
export const topicKey = (topic: string) => topic.toLowerCase()

/** Identity of a DM conversation: the sorted ids of the other participants. */
export const dmKey = (userIds: number[]) => [...userIds].sort((a, b) => a - b).join(',')

export const parseDmKey = (key: string): number[] => (key === '' ? [] : key.split(',').map(Number))

export function narrowKey(n: NarrowSpec): string {
  if (n.kind === 'dm') return `dm:${dmKey(n.userIds)}`
  return n.topic === undefined ? `stream:${n.streamId}` : `stream:${n.streamId}/topic:${topicKey(n.topic)}`
}

export function parseNarrowKey(key: string): NarrowSpec {
  if (key.startsWith('dm:')) return { kind: 'dm', userIds: parseDmKey(key.slice(3)) }
  const m = /^stream:(\d+)(?:\/topic:(.*))?$/s.exec(key)
  if (!m) throw new Error(`Bad narrow key: ${key}`)
  return { kind: 'stream', streamId: Number(m[1]), topic: m[2] }
}

export function toApiNarrow(n: NarrowSpec, selfId: number): Narrow {
  if (n.kind === 'dm') {
    return [{ operator: 'dm', operand: n.userIds.length ? n.userIds : [selfId] }]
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

export function matchesNarrow(m: Message, n: NarrowSpec, selfId: number): boolean {
  if (n.kind === 'dm') {
    return m.type === 'private' && dmKey(dmParticipants(m, selfId)) === dmKey(n.userIds)
  }
  if (m.type !== 'stream' || m.stream_id !== n.streamId) return false
  return n.topic === undefined || topicKey(m.subject) === topicKey(n.topic)
}

/** Inserts ids into a sorted id list, without duplicates. */
export function mergeIds(into: number[], ids: number[]): number[] {
  const set = new Set(into)
  for (const id of ids) set.add(id)
  return [...set].sort((a, b) => a - b)
}
