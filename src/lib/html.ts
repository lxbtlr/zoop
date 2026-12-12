import DOMPurify from 'dompurify'

// Message HTML comes from the Zulip server. The webview can call Tauri
// commands (for example the keychain), so all server HTML goes through
// DOMPurify before it reaches the DOM.

const URL_ATTRS = ['href', 'src'] as const

/**
 * Images with this attribute are uploads that need the account's
 * credentials. The message view loads them and sets `src`.
 */
export const AUTH_SRC_ATTR = 'data-zoop-auth-src'

/** Maximum displayed height of an image in a message, in CSS pixels. */
const IMAGE_MAX_HEIGHT = 240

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
  const realm = new URL(realmUrl)
  // Zulip draws Unicode emoji from its own sprite sheet; the class names the
  // code points (`emoji-1f44b`, `emoji-1f468-200d-1f4bb`). Show the character.
  for (const span of fragment.querySelectorAll<HTMLElement>('span.emoji')) {
    const m = /(?:^|\s)emoji-([0-9a-f]+(?:-[0-9a-f]+)*)(?:\s|$)/.exec(span.className)
    if (!m) continue
    try {
      span.textContent = String.fromCodePoint(...m[1].split('-').map((h) => parseInt(h, 16)))
    } catch {
      // Unknown code points keep Zulip's `:name:` text.
    }
  }
  // Zulip thumbnails carry their size. As width and height attributes it
  // lets the browser reserve the image's box before the image loads, so
  // the message does not change height when it arrives.
  for (const img of fragment.querySelectorAll<HTMLImageElement>('img[data-original-dimensions]')) {
    const m = /^(\d+)x(\d+)$/.exec(img.dataset.originalDimensions ?? '')
    if (!m) continue
    // The displayed size: the original, scaled down to the maximum height.
    const scale = Math.min(1, IMAGE_MAX_HEIGHT / Number(m[2]))
    img.setAttribute('width', String(Math.round(Number(m[1]) * scale)))
    img.setAttribute('height', String(Math.round(Number(m[2]) * scale)))
  }
  for (const el of fragment.querySelectorAll<HTMLElement>('[href], [src]')) {
    for (const attr of URL_ATTRS) {
      const value = el.getAttribute(attr)
      if (!value) continue
      let url: URL
      try {
        url = new URL(value, realmUrl)
      } catch {
        el.removeAttribute(attr)
        continue
      }
      const isUpload = url.origin === realm.origin && url.pathname.startsWith('/user_uploads/')
      if (el.tagName === 'IMG' && attr === 'src' && isUpload) {
        el.removeAttribute('src')
        el.setAttribute(AUTH_SRC_ATTR, url.toString())
      } else {
        el.setAttribute(attr, url.toString())
      }
    }
    if (el.tagName === 'A') el.setAttribute('data-external', '')
  }
  const div = document.createElement('div')
  div.append(fragment)
  return div.innerHTML
}
