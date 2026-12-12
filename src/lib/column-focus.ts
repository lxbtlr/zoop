// Columns register their DOM nodes here, so that keyboard commands can move
// focus without a React re-render round trip. The strip also publishes the
// order it displays, which can lag behind the computed order while the
// user works in the strip.

type ColumnNodes = { root: HTMLElement; composer: HTMLTextAreaElement | null }

const nodes = new Map<string, ColumnNodes>()
let displayedOrder: string[] = []

export function registerColumn(key: string, n: ColumnNodes): () => void {
  nodes.set(key, n)
  return () => {
    if (nodes.get(key) === n) nodes.delete(key)
  }
}

export function setDisplayedOrder(keys: string[]): void {
  displayedOrder = keys
}

export function getDisplayedOrder(): string[] {
  return displayedOrder
}

/** Scrolls the column into view and puts the caret in its composer. */
export function focusColumnComposer(key: string): void {
  const n = nodes.get(key)
  if (!n) return
  n.root.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  n.composer?.focus({ preventScroll: true })
}
