// Composers register an insert function under their column key, so that
// actions such as "Quote and reply" can add text to the right composer.

type Insert = (text: string) => void

const composers = new Map<string, Insert>()

export function registerComposer(key: string, insert: Insert): () => void {
  composers.set(key, insert)
  return () => {
    if (composers.get(key) === insert) composers.delete(key)
  }
}

/** Adds text to the composer of a column. Returns false when that column has no composer. */
export function insertIntoComposer(key: string, text: string): boolean {
  const insert = composers.get(key)
  if (!insert) return false
  insert(text)
  return true
}
