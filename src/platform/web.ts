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
  // Browsers play their own sound, or none, with a notification.
  notify: async ({ title, body }) => {
    if (!('Notification' in window)) return
    if (Notification.permission === 'default') await Notification.requestPermission()
    if (Notification.permission === 'granted') new Notification(title, { body })
  },
  setBadge: (count) => {
    document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle
    // Installed web apps also show a badge on their icon.
    if (count > 0) void navigator.setAppBadge?.(count).catch(() => {})
    else void navigator.clearAppBadge?.().catch(() => {})
  },
  openUrl: (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
}
