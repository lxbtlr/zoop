import type { Platform } from './types'

const STATE_KEY = 'zoop.state'
const secretKey = (account: string) => `zoop.secret.${account}`
const baseTitle = document.title

/**
 * A browser. Zulip servers allow cross-origin API requests, so requests go
 * straight to the server. State and API keys live in localStorage; the
 * content security policy and the sanitizing of server HTML protect them.
 */
export const platform: Platform = {
  kind: 'web',
  fetch: globalThis.fetch.bind(globalThis),
  storage: {
    load: async () => {
      const raw = localStorage.getItem(STATE_KEY)
      return raw ? JSON.parse(raw) : undefined
    },
    save: (data) => localStorage.setItem(STATE_KEY, JSON.stringify(data)),
  },
  secrets: {
    set: async (account, secret) => localStorage.setItem(secretKey(account), secret),
    get: async (account) => localStorage.getItem(secretKey(account)),
    delete: async (account) => localStorage.removeItem(secretKey(account)),
  },
  // Browsers play their own sound, or none, with a notification. Permission
  // comes from a click: Settings, or the prompt after sign-in.
  notify: async ({ title, body }) => {
    if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body })
  },
  notificationPermission: {
    get: async () => ('Notification' in window ? Notification.permission : 'unsupported'),
    request: async () => ('Notification' in window ? Notification.requestPermission() : 'unsupported'),
  },
  setBadge: (count) => {
    document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle
    // Installed web apps also show a badge on their icon.
    if (count > 0) void navigator.setAppBadge?.(count).catch(() => {})
    else void navigator.clearAppBadge?.().catch(() => {})
  },
  setWindowTheme: () => {},
  openUrl: (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
  // Uploads come without CORS headers, so the page cannot read their bytes to
  // save them. The new tab shows the file, where the browser can save it.
  saveFile: async (url) => {
    window.open(url, '_blank', 'noopener,noreferrer')
    return null
  },
  revealFile: () => {},
}
