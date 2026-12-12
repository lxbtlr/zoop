import DOMPurify from 'dompurify'

// Message HTML comes from the Zulip server. The webview can call Tauri
// commands (for example the keychain), so all server HTML goes through
// DOMPurify before it reaches the DOM.

const URL_ATTRS = ['href', 'src'] as const

/**
 * Sanitizes server HTML and makes relative URLs absolute against the realm.
 * Links get `data-external` so that a click handler opens them in the browser.
 */
export function sanitizeServerHtml(html: string, realmUrl: string): string {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'video', 'audio'],
    FORBID_ATTR: ['style'],
  })
  if (!fragment) return ''
  for (const el of fragment.querySelectorAll<HTMLElement>('[href], [src]')) {
    for (const attr of URL_ATTRS) {
      const value = el.getAttribute(attr)
      if (!value) continue
      try {
        el.setAttribute(attr, new URL(value, realmUrl).toString())
      } catch {
        el.removeAttribute(attr)
      }
    }
    if (el.tagName === 'A') el.setAttribute('data-external', '')
  }
  const div = document.createElement('div')
  div.append(fragment)
  return div.innerHTML
}
