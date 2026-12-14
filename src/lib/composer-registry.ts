import type { Quote } from '@/state/store'

// Composers register a handle under their column key, so that actions such as
// "Quote and reply", and files dropped on a column, reach the right composer.

export type ComposerHandle = {
  /** Adds text at the end of the message. */
  insert: (text: string) => void
  /** Adds a quote with a reply field under it. */
  quote: (q: Quote) => void
  /** Uploads files and shows them as attachments. */
  attach: (files: File[]) => void
}

const composers = new Map<string, ComposerHandle>()

export function registerComposer(key: string, handle: ComposerHandle): () => void {
  composers.set(key, handle)
  return () => {
    if (composers.get(key) === handle) composers.delete(key)
  }
}

/** Adds text to the composer of a column. Returns false when that column has no composer. */
export function insertIntoComposer(key: string, text: string): boolean {
  const c = composers.get(key)
  c?.insert(text)
  return !!c
}

/** Adds a quote to the composer of a column. Returns false when that column has no composer. */
export function quoteIntoComposer(key: string, q: Quote): boolean {
  const c = composers.get(key)
  c?.quote(q)
  return !!c
}

/** Attaches files to the composer of a column. Returns false when that column has no composer. */
export function attachToComposer(key: string, files: File[]): boolean {
  const c = composers.get(key)
  c?.attach(files)
  return !!c
}
