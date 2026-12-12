import type { Session } from '@/state/store'

export type Trigger = '@' | '#' | ':'

export type Suggestion = {
  key: string
  label: string
  detail?: string
  /** Avatar URL, emoji image URL, or a literal emoji. */
  image?: string
  glyph?: string
  color?: string
  /** Text that replaces the trigger and the query. */
  insert: string
}

const MAX = 8

/** Finds an autocomplete trigger right before the caret. */
export function findTrigger(text: string, caret: number): { trigger: Trigger; query: string; start: number } | null {
  const before = text.slice(0, caret)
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

export function channelSuggestions(session: Session, query: string): Suggestion[] {
  return Object.values(session.subscriptions)
    .filter((s) => matches(s.name, query))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, MAX)
    .map((s) => ({
      key: `c${s.stream_id}`,
      label: s.name,
      glyph: s.invite_only ? '🔒' : '#',
      color: s.color,
      insert: `#**${s.name}** `,
    }))
}

type EmojiData = Record<string, { name: string; slug: string }>
let emojiData: Promise<{ glyph: string; slug: string; name: string }[]> | null = null

/** Loads the Unicode emoji table on first use. */
function loadEmoji() {
  emojiData ??= import('unicode-emoji-json/data-by-emoji.json').then((mod) =>
    Object.entries(mod.default as EmojiData).map(([glyph, e]) => ({ glyph, slug: e.slug, name: e.name })),
  )
  return emojiData
}

export async function emojiSuggestions(session: Session, query: string, realmUrl: string): Promise<Suggestion[]> {
  const q = query.toLowerCase()
  const custom: Suggestion[] = Object.values(session.realmEmoji)
    .filter((e) => !e.deactivated && matches(e.name, q))
    .slice(0, MAX)
    .map((e) => ({
      key: `r${e.id}`,
      label: `:${e.name}:`,
      image: new URL(e.source_url, realmUrl).toString(),
      insert: `:${e.name}: `,
    }))
  const unicode = (await loadEmoji())
    .filter((e) => matches(e.slug, q))
    .sort((a, b) => Number(!a.slug.startsWith(q)) - Number(!b.slug.startsWith(q)))
    .slice(0, MAX - Math.min(custom.length, MAX / 2))
    // A Unicode character renders as emoji in Zulip without knowing its name.
    .map((e) => ({ key: `e${e.slug}`, label: `:${e.slug}:`, glyph: e.glyph, insert: `${e.glyph} ` }))
  return [...custom.slice(0, MAX / 2), ...unicode].slice(0, MAX)
}
