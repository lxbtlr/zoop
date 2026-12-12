const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
const dayYearFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export const formatTime = (unixSeconds: number) => timeFmt.format(unixSeconds * 1000)

export function formatDay(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.getFullYear() === today.getFullYear() ? dayFmt.format(d) : dayYearFmt.format(d)
}

export const sameDay = (a: number, b: number) =>
  new Date(a * 1000).toDateString() === new Date(b * 1000).toDateString()

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase() || '?'
}

/** Compact time since a moment: now, 5m, 3h, 2d, 3w, 4mo, 1y. */
export function timeAgo(unixSeconds: number, nowMs = Date.now()): string {
  const s = Math.max(0, nowMs / 1000 - unixSeconds)
  if (s < 60) return 'now'
  const m = s / 60
  if (m < 60) return `${Math.floor(m)}m`
  const h = m / 60
  if (h < 24) return `${Math.floor(h)}h`
  const d = h / 24
  if (d < 7) return `${Math.floor(d)}d`
  if (d < 30) return `${Math.floor(d / 7)}w`
  if (d < 365) return `${Math.floor(d / 30)}mo`
  return `${Math.floor(d / 365)}y`
}

/** The message of an error, for a toast. */
export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
