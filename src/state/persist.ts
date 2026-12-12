import { invoke } from '@tauri-apps/api/core'
import { load, type Store } from '@tauri-apps/plugin-store'
import { useApp, type Account, type TopicPrefs } from './store'

/** The part of AppState that survives a restart. API keys are not here. */
type Persisted = {
  version: 2
  accounts: Account[]
  activeAccountId: string | null
  activeStream: Record<string, number | null>
  topicPrefs: Record<string, Record<number, TopicPrefs>>
  leftSidebarOpen: boolean
  rightSidebarOpen: boolean
}

const KEY = 'state'
let store: Store | null = null

export async function loadPersisted(): Promise<Partial<Persisted>> {
  store = await load('zoop.json', { autoSave: 300, defaults: {} })
  const data = await store.get<Record<string, unknown> & { version?: number }>(KEY)
  if (data?.version === 2) return data as Persisted
  // Version 1 had channel columns. Keep the accounts and the window layout.
  if (data?.version === 1) {
    const { columns: _, ...rest } = data
    return { ...(rest as Partial<Persisted>), version: 2 }
  }
  return {}
}

/** Writes the persisted slice to disk each time it changes. */
export function startPersisting(): () => void {
  let last: Persisted | null = null
  return useApp.subscribe((s) => {
    if (!s.hydrated || !store) return
    const data: Persisted = {
      version: 2,
      accounts: s.accounts,
      activeAccountId: s.activeAccountId,
      activeStream: s.activeStream,
      topicPrefs: s.topicPrefs,
      leftSidebarOpen: s.leftSidebarOpen,
      rightSidebarOpen: s.rightSidebarOpen,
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
