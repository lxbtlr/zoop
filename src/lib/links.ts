import { platform } from '@/platform'

/** Click handler for server HTML: opens sanitized links in the system browser. */
export function openExternalLink(e: React.MouseEvent): void {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-external]')
  if (!a) return
  e.preventDefault()
  const href = a.getAttribute('href')
  if (href && /^(https?|mailto):/.test(href)) platform.openUrl(href)
}
