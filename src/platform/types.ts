/**
 * What Zoop needs from the place it runs: the desktop app (Tauri) or a
 * browser. The build chooses the implementation: `@/platform` resolves to
 * `tauri.ts` or `web.ts`.
 */
/** `default`: the user has not decided yet. */
export type NotificationState = 'granted' | 'denied' | 'default' | 'unsupported'

export type Platform = {
  kind: 'desktop' | 'web'
  /** HTTP to Zulip servers. */
  fetch: typeof globalThis.fetch
  /** The saved app state: accounts, views and column settings. API keys are not here. */
  storage: {
    load: () => Promise<unknown>
    save: (data: unknown) => void
  }
  /** API keys, by account id. */
  secrets: {
    set: (account: string, secret: string) => Promise<void>
    get: (account: string) => Promise<string | null>
    delete: (account: string) => Promise<void>
  }
  /** Shows a system notification, if the user allows notifications. */
  notify: (n: { title: string; body: string; sound: boolean }) => Promise<void>
  /** The user's permission for notifications. `request` must run from a click in browsers. */
  notificationPermission: {
    get: () => Promise<NotificationState>
    request: () => Promise<NotificationState>
  }
  /** The unread count on the dock icon or the browser tab. Zero clears it. */
  setBadge: (count: number) => void
  /**
   * Sets the window's light or dark appearance (title bar and window
   * controls). Null: the same as the operating system.
   */
  setWindowTheme: (theme: 'light' | 'dark' | null) => void
  /** Opens a URL in the user's browser. */
  openUrl: (url: string) => void
  /**
   * Saves the file at `url` (http(s) or blob) under `name`. Returns the saved
   * path, or null when the platform cannot save files and opened the URL in
   * a new tab instead.
   */
  saveFile: (url: string, name: string) => Promise<string | null>
  /** Shows a saved file in the file manager. */
  revealFile: (path: string) => void
}
