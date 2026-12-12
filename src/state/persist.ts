import { invoke } from '@tauri-apps/api/core'
import { load, type Store } from '@tauri-apps/plugin-store'
import { emptyPrefs, streamView, useApp, type Account, type ColumnPrefs, type ViewKey } from './store'

/** The part of AppState that survives a restart. API keys are not here. */
type Persisted = {
  version: 3
  accounts: Account[]
  activeAccountId: string | null
  activeView: Record<string, ViewKey | null>
  columnPrefs: Record<string, Partial<Record<ViewKey, ColumnPrefs>>>
  collapsedSections: Record<string, string[]>
  leftSidebarOpen: boolean
  rightSidebarOpen: boolean
  layout?: 'columns' | 'focus'
  rightSidebarTab?: 'people' | 'topics'
}

type Saved = Record<string, unknown> & { version?: number }

const KEY = 'state'
let store: Store | null = null

export async function loadPersisted(): Promise<Partial<Persisted>> {
  store = await load('zoop.json', { autoSave: 300, defaults: {} })
  return migrate(await store.get<Saved>(KEY))
}

function migrate(data: Saved | undefined): Partial<Persisted> {
  if (!data) return {}
  if (data.version === 3) return data as Persisted

  const base: Partial<Persisted> = {
    accounts: data.accounts as Account[] | undefined,
    activeAccountId: data.activeAccountId as string | null | undefined,
    leftSidebarOpen: data.leftSidebarOpen as boolean | undefined,
    rightSidebarOpen: data.rightSidebarOpen as boolean | undefined,
  }
  if (data.version !== 2) return base // Version 1 layouts do not carry over.

  // Version 2 kept a stream id per account and topic prefs per stream id.
  type V2Prefs = { pinned: string[]; hidden: string[]; pulled: string[] }
  const activeStream = (data.activeStream ?? {}) as Record<string, number | null>
  const topicPrefs = (data.topicPrefs ?? {}) as Record<string, Record<string, V2Prefs>>
  base.activeView = Object.fromEntries(
    Object.entries(activeStream).map(([acct, id]) => [acct, id == null ? null : streamView(id)]),
  )
  base.columnPrefs = Object.fromEntries(
    Object.entries(topicPrefs).map(([acct, byStream]) => [
      acct,
      Object.fromEntries(
        Object.entries(byStream).map(([id, p]) => [streamView(Number(id)), { ...emptyPrefs(), ...p }]),
      ),
    ]),
  )
  return base
}

/** Column prefs of search views are temporary; they do not go to disk. */
const searchFreeCache = new WeakMap<object, Persisted['columnPrefs']>()
function withoutSearchViews(prefs: Persisted['columnPrefs']): Persisted['columnPrefs'] {
  // The same input gives the same output object, so the change check below stays cheap.
  let out = searchFreeCache.get(prefs)
  if (!out) {
    out = Object.fromEntries(
      Object.entries(prefs).map(([acct, byView]) => [
        acct,
        Object.fromEntries(Object.entries(byView ?? {}).filter(([view]) => !view.startsWith('search:'))),
      ]),
    )
    searchFreeCache.set(prefs, out)
  }
  return out
}

/** Writes the persisted slice to disk each time it changes. */
export function startPersisting(): () => void {
  let last: Persisted | null = null
  return useApp.subscribe((s) => {
    if (!s.hydrated || !store) return
    const data: Persisted = {
      version: 3,
      accounts: s.accounts,
      activeAccountId: s.activeAccountId,
      activeView: s.activeView,
      columnPrefs: withoutSearchViews(s.columnPrefs),
      collapsedSections: s.collapsedSections,
      leftSidebarOpen: s.leftSidebarOpen,
      rightSidebarOpen: s.rightSidebarOpen,
      layout: s.layout,
      rightSidebarTab: s.rightSidebarTab,
    }
    // Immer keeps references stable, so a shallow compare finds real changes.
    const changed =
      !last || (Object.keys(data) as (keyof Persisted)[]).some((k) => data[k] !== last![k])
    if (!changed) return
    last = data
    void store.set(KEY, data)
  })
}

export const secrets = {
  set: (account: string, secret: string) => invoke<void>('secret_set', { account, secret }),
  get: (account: string) => invoke<string | null>('secret_get', { account }),
  delete: (account: string) => invoke<void>('secret_delete', { account }),
}

// This module holds live state (connections, the store, the store file).
// A hot swap would leave that state split between two module copies, so a
// change to it reloads the page.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload())
