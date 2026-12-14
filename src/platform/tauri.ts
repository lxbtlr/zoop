import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { fetch } from '@tauri-apps/plugin-http'
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener'
import { load, type Store } from '@tauri-apps/plugin-store'
import type { Platform } from './types'

const KEY = 'state'
let store: Store | null = null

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
  // macOS asks the user the first time the app requests permission.
  notify: async ({ title, body, sound }) => {
    if ((await platform.notificationPermission.request()) !== 'granted') return
    // The macOS system sound for notifications.
    sendNotification({ title, body, ...(sound ? { sound: 'Ping' } : {}) })
  },
  notificationPermission: {
    // The plugin does not tell "denied" from "not asked yet".
    get: async () => ((await isPermissionGranted().catch(() => false)) ? 'granted' : 'default'),
    request: async () => {
      if (await isPermissionGranted().catch(() => false)) return 'granted'
      const result = await requestPermission().catch(() => 'denied' as const)
      return result === 'granted' ? 'granted' : 'denied'
    },
  },
  setBadge: (count) =>
    void getCurrentWindow()
      .setBadgeCount(count > 0 ? count : undefined)
      .catch(() => {}),
  setWindowTheme: (theme) =>
    void getCurrentWindow()
      .setTheme(theme)
      .catch(() => {}),
  openUrl: (url) => void openUrl(url),
  // The webview cancels downloads, so the bytes go to a Rust command.
  saveFile: async (url, name) => {
    // Blob URLs exist only in the webview; the plugin fetches the rest.
    const res = await (url.startsWith('blob:') ? globalThis.fetch(url) : fetch(url))
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const bytes = new Uint8Array(await res.arrayBuffer())
    return invoke<string>('save_download', bytes, { headers: { 'x-filename': encodeURIComponent(name) } })
  },
  revealFile: (path) => void revealItemInDir(path).catch(() => {}),
}
