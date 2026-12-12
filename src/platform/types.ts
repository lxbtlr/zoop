/**
 * What Zoop needs from the place it runs: the desktop app (Tauri) or a
 * browser. The build chooses the implementation: `@/platform` resolves to
 * `tauri.ts` or `web.ts`.
 */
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
  /** Shows a system notification. Asks for permission the first time. */
  notify: (n: { title: string; body: string; sound: boolean }) => Promise<void>
  /** The unread count on the dock icon or the browser tab. Zero clears it. */
  setBadge: (count: number) => void
  /** Opens a URL in the user's browser. */
  openUrl: (url: string) => void
}
