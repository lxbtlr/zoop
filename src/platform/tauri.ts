import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { fetch } from '@tauri-apps/plugin-http'
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { openUrl } from '@tauri-apps/plugin-opener'
import { load, type Store } from '@tauri-apps/plugin-store'
import type { Platform } from './types'

const KEY = 'state'
let store: Store | null = null
let permission: Promise<boolean> | null = null

/** The desktop app. API keys live in the OS keychain. */
export const platform: Platform = {
  kind: 'desktop',
  // The plugin's fetch runs in Rust, outside the browser's cross-origin rules.
  fetch,
  storage: {
    load: async () => {
      store = await load('zoop.json', { autoSave: 300, defaults: {} })
      return store.get(KEY)
    },
    save: (data) => void store?.set(KEY, data),
  },
  secrets: {
    set: (account, secret) => invoke<void>('secret_set', { account, secret }),
    get: (account) => invoke<string | null>('secret_get', { account }),
    delete: (account) => invoke<void>('secret_delete', { account }),
  },
  notify: async ({ title, body, sound }) => {
    permission ??= isPermissionGranted()
      .then(async (granted) => granted || (await requestPermission()) === 'granted')
      .catch(() => false)
    if (!(await permission)) return
    // The macOS system sound for notifications.
    sendNotification({ title, body, ...(sound ? { sound: 'Ping' } : {}) })
  },
  setBadge: (count) =>
    void getCurrentWindow()
      .setBadgeCount(count > 0 ? count : undefined)
      .catch(() => {}),
  openUrl: (url) => void openUrl(url),
}
