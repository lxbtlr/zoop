import { loadEmoji, searchEmoji } from '@/state/emoji'
import type { Session } from '@/state/store'

/** `>`: a topic of a channel, after `#**channel>`. */
export type Trigger = '@' | '#' | ':' | '>'

export type Suggestion = {
  key: string
  label: string
  detail?: string
  /** Avatar URL, emoji image URL, or a literal emoji. */
  image?: string
  glyph?: string
  /** An icon instead of a glyph: a topic. */
  icon?: 'topic'
  color?: string
  /** Text that replaces the trigger and the query. */
  insert: string
}

const MAX = 8

export type FoundTrigger = {
  trigger: Trigger
  query: string
  /** Where the replaced text starts: the trigger character. */
  start: number
  /** For a topic: the channel name as typed. */
  channel?: string
}

/**
 * A topic link in progress: `#**channel>query`, `#**channel**>query` (a
 * channel picked from the list, then `>`), or `#chan>query`. Topic names
 * may hold spaces.
 */
const TOPIC_TRIGGER = /(?:^|[\s(])#(?:\*\*([^*>\n]+?)(?:\*\*)?|([^\s#*>@:]+))>([^*\n>]*)$/

/** Finds an autocomplete trigger right before the caret. */
export function findTrigger(text: string, caret: number): FoundTrigger | null {
  const before = text.slice(0, caret)
  const topic = TOPIC_TRIGGER.exec(before)
  if (topic) {
    const query = topic[3]
    const start = before.lastIndexOf('#', caret - query.length - 1)
    return { trigger: '>', query, start, channel: topic[1] ?? topic[2] }
  }
  // A trigger starts a word. Mentions allow one space ("@ada lov").
  const m = /(?:^|[\s(])([@#:])([^\s@#:]*(?: [^\s@#:]*)?)$/.exec(before)
  if (!m) return null
  const trigger = m[1] as Trigger
  const query = m[2]
  if (trigger !== '@' && query.includes(' ')) return null
  if (trigger === ':' && query.length < 2) return null
  return { trigger, query, start: caret - query.length - 1 }
}

const matches = (text: string, query: string) => {
  const t = text.toLowerCase()
  const q = query.toLowerCase()
  return t.startsWith(q) || t.includes(` ${q}`) || t.includes(`_${q}`)
}

/**
 * How well `text` matches `query`, lower is better, or null for no match:
 * 0 starts with it, 1 a word starts with it, 2 holds it, 3 and more holds
 * its letters in order (a fuzzy match), more for wider gaps.
 */
export function fuzzyScore(text: string, query: string): number | null {
  const t = text.toLowerCase()
  const q = query.toLowerCase().trim()
  if (!q) return 0
  const at = t.indexOf(q)
  if (at === 0) return 0
  if (at > 0) return /[\s\-_/.:(>]/.test(t[at - 1]) ? 1 : 2
  let pos = -1
  let gaps = 0
  for (const ch of q) {
    if (ch === ' ') continue
    const next = t.indexOf(ch, pos + 1)
    if (next < 0) return null
    if (pos >= 0) gaps += next - pos - 1
    pos = next
  }
  return 3 + gaps / 100
}

/** The subscribed channel that a typed name means: the exact name, or the best fuzzy match. */
export function resolveChannel(session: Session, typed: string): number | null {
  const subs = Object.values(session.subscriptions)
  const exact = subs.find((s) => s.name.toLowerCase() === typed.trim().toLowerCase())
  if (exact) return exact.stream_id
  let best: { id: number; score: number } | null = null
  for (const s of subs) {
    const score = fuzzyScore(s.name, typed)
    if (score !== null && (!best || score < best.score)) best = { id: s.stream_id, score }
  }
  return best?.id ?? null
}

/** Topics of a channel that match, best first; among equals, the most recent first. */
export function topicSuggestions(session: Session, streamId: number, query: string): Suggestion[] {
  const sub = session.subscriptions[streamId]
  if (!sub) return []
  const seen = new Map<string, { name: string; maxId: number }>()
  for (const t of session.topics[streamId]?.list ?? []) seen.set(t.name.toLowerCase(), t)
  for (const [key, name] of Object.entries(session.topicNames[streamId] ?? {})) if (!seen.has(key)) seen.set(key, { name, maxId: 0 })
  const scored: { name: string; maxId: number; score: number }[] = []
  for (const t of seen.values()) {
    const score = fuzzyScore(t.name, query)
    if (score !== null) scored.push({ ...t, score })
  }
  return scored
    .sort((a, b) => a.score - b.score || b.maxId - a.maxId)
    .slice(0, MAX)
    .map((t) => ({
      key: `t${streamId}:${t.name}`,
      label: t.name || 'general chat',
      detail: `#${sub.name}`,
      icon: 'topic',
      color: sub.color,
      insert: `#**${sub.name}>${t.name}** `,
    }))
}

export function userSuggestions(session: Session, query: string, realmUrl: string): Suggestion[] {
  const users = Object.values(session.users).filter((u) => u.is_active !== false)
  const nameCount = new Map<string, number>()
  for (const u of users) nameCount.set(u.full_name, (nameCount.get(u.full_name) ?? 0) + 1)
  return users
    .filter((u) => matches(u.full_name, query) || u.email.toLowerCase().startsWith(query.toLowerCase()))
    .sort((a, b) => Number(a.is_bot) - Number(b.is_bot) || a.full_name.localeCompare(b.full_name))
    .slice(0, MAX)
    .map((u) => ({
      key: `u${u.user_id}`,
      label: u.full_name,
      detail: u.email,
      image: u.avatar_url ? new URL(u.avatar_url, realmUrl).toString() : undefined,
      // Zulip needs the id when two users share a name.
      insert: nameCount.get(u.full_name)! > 1 ? `@**${u.full_name}|${u.user_id}** ` : `@**${u.full_name}** `,
    }))
}

/**
 * Channels that match, best first. Picking one inserts `#**channel**`;
 * typing `>` after it continues with the channel's topics.
 */
export function channelSuggestions(session: Session, query: string): Suggestion[] {
  return Object.values(session.subscriptions)
    .map((s) => ({ s, score: fuzzyScore(s.name, query) }))
    .filter((x): x is { s: (typeof x)['s']; score: number } => x.score !== null)
    .sort((a, b) => a.score - b.score || a.s.name.localeCompare(b.s.name))
    .slice(0, MAX)
    .map(({ s }) => ({
      key: `c${s.stream_id}`,
      label: s.name,
      glyph: s.invite_only ? '🔒' : '#',
      color: s.color,
      insert: `#**${s.name}** `,
    }))
}

/** Emoji suggestions from the server's emoji table and the organization's custom emoji. */
export async function emojiSuggestions(accountId: string, query: string): Promise<Suggestion[]> {
  return searchEmoji(await loadEmoji(accountId), query, MAX).map((e) => ({
    key: `${e.type}:${e.code}`,
    label: `:${e.name}:`,
    glyph: e.glyph,
    image: e.imageUrl,
    // Zulip renders `:name:` as the emoji, for Unicode and custom emoji alike.
    insert: `:${e.name}: `,
  }))
}
