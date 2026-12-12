import type { Message, Narrow } from '@/zulip/types'

/**
 * A message filter: a whole stream, or one topic in it. Zulip compares topic
 * names without case, so keys use `topicKey`.
 */
export type NarrowSpec = { streamId: number; topic?: string }

/** Identity of a topic within its stream. */
export const topicKey = (topic: string) => topic.toLowerCase()

export function narrowKey(n: NarrowSpec): string {
  return n.topic === undefined ? `stream:${n.streamId}` : `stream:${n.streamId}/topic:${topicKey(n.topic)}`
}

export function parseNarrowKey(key: string): NarrowSpec {
  const m = /^stream:(\d+)(?:\/topic:(.*))?$/s.exec(key)
  if (!m) throw new Error(`Bad narrow key: ${key}`)
  return { streamId: Number(m[1]), topic: m[2] }
}

export function toApiNarrow(n: NarrowSpec): Narrow {
  // `stream` is the legacy name of `channel`; all supported servers accept it.
  const out: Narrow = [{ operator: 'stream', operand: n.streamId }]
  if (n.topic !== undefined) out.push({ operator: 'topic', operand: n.topic })
  return out
}

export function matchesNarrow(m: Message, n: NarrowSpec): boolean {
  if (m.type !== 'stream' || m.stream_id !== n.streamId) return false
  return n.topic === undefined || topicKey(m.subject) === topicKey(n.topic)
}

/** Inserts ids into a sorted id list, without duplicates. */
export function mergeIds(into: number[], ids: number[]): number[] {
  const set = new Set(into)
  for (const id of ids) set.add(id)
  return [...set].sort((a, b) => a - b)
}
