export const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

/** True when the event has the platform command modifier (⌘ on macOS, Ctrl elsewhere). */
export const hasMod = (e: KeyboardEvent | React.KeyboardEvent) => (isMac ? e.metaKey : e.ctrlKey)

export const modKey = isMac ? '⌘' : 'Ctrl'
