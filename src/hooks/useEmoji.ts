import { useEffect, useState } from 'react'
import { loadEmoji, type EmojiEntry } from '@/state/emoji'
import { useApp } from '@/state/store'

/** An account's emoji by name, aliases included. Null until the table loads. */
export function useEmojiTable(accountId: string | undefined): Map<string, EmojiEntry> | null {
  const [loaded, setLoaded] = useState<{ accountId: string; table: Map<string, EmojiEntry> } | null>(null)
  useEffect(() => {
    if (!accountId) return
    let live = true
    void loadEmoji(accountId).then((all) => {
      if (!live) return
      const table = new Map<string, EmojiEntry>()
      for (const e of all) for (const n of [e.name, ...e.aliases]) if (!table.has(n)) table.set(n, e)
      setLoaded({ accountId, table })
    })
    return () => {
      live = false
    }
  }, [accountId])
  return loaded && loaded.accountId === accountId ? loaded.table : null
}

/** The quick reactions the account has, in settings order. Names it does not have are left out. */
export function useQuickEmoji(accountId: string | undefined): EmojiEntry[] {
  const names = useApp((s) => s.quickReactions)
  const table = useEmojiTable(accountId)
  if (!table) return []
  return names.map((n) => table.get(n)).filter((e): e is EmojiEntry => !!e)
}
