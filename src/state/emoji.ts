import type { ReactionType } from '@/zulip/types'
import { clientFor } from './actions'
import { useApp, type Session } from './store'

/** One emoji that Zulip accepts, by its canonical name. */
export type EmojiEntry = {
  name: string
  /** Other names of the same emoji. */
  aliases: string[]
  code: string
  type: ReactionType
  /** The character, for Unicode emoji. */
  glyph?: string
  /** The image, for custom emoji. */
  imageUrl?: string
}

/** Quick reactions, by Zulip emoji name. */
export const QUICK_REACTIONS = ['+1', 'tada', 'heart', 'joy', 'eyes', 'check']

/** The character for a Zulip Unicode emoji code, such as `1f44d` or `1f468-200d-1f4bb`. */
export function glyphForCode(code: string): string | undefined {
  try {
    return String.fromCodePoint(...code.split('-').map((h) => parseInt(h, 16)))
  } catch {
    return undefined
  }
}

const unicodeTables = new Map<string, Promise<EmojiEntry[]>>()

/** Loads the server's Unicode emoji table once per URL. */
function loadUnicode(accountId: string, session: Session): Promise<EmojiEntry[]> {
  const client = clientFor(accountId)
  if (!client || !session.emojiDataUrl) return Promise.resolve([])
  const url = client.resolveUrl(session.emojiDataUrl)
  let table = unicodeTables.get(url)
  if (!table) {
    table = client.getJson<{ code_to_names: Record<string, string[]> }>(url).then((data) =>
      Object.entries(data.code_to_names).map(([code, names]) => ({
        name: names[0],
        aliases: names.slice(1),
        code,
        type: 'unicode_emoji' as const,
        glyph: glyphForCode(code),
      })),
    )
    table.catch(() => unicodeTables.delete(url))
    unicodeTables.set(url, table)
  }
  return table
}

/** Every emoji of an account: custom emoji first, then Unicode emoji. */
export async function loadEmoji(accountId: string): Promise<EmojiEntry[]> {
  const state = useApp.getState()
  const session = state.sessions[accountId]
  const realmUrl = state.accounts.find((a) => a.id === accountId)?.realmUrl
  if (!session || !realmUrl) return []
  const custom: EmojiEntry[] = Object.values(session.realmEmoji)
    .filter((e) => !e.deactivated)
    .map((e) => ({
      name: e.name,
      aliases: [],
      code: e.id,
      type: 'realm_emoji',
      imageUrl: new URL(e.source_url, realmUrl).toString(),
    }))
  return [...custom, ...(await loadUnicode(accountId, session))]
}

/** Emoji whose name or alias starts with the query, or has a word that does. */
export function searchEmoji(entries: EmojiEntry[], query: string, limit: number): EmojiEntry[] {
  const q = query.toLowerCase().replace(/^:|:$/g, '')
  if (!q) return entries.slice(0, limit)
  const scored: [number, EmojiEntry][] = []
  for (const e of entries) {
    const names = [e.name, ...e.aliases]
    if (names.some((n) => n.startsWith(q))) scored.push([0, e])
    else if (names.some((n) => n.includes(`_${q}`))) scored.push([1, e])
  }
  return scored
    .sort((a, b) => a[0] - b[0])
    .slice(0, limit)
    .map(([, e]) => e)
}
