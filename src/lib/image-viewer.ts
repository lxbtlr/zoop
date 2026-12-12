import { create } from 'zustand'

/** An image in a message: the original file, and the preview that shows in the message. */
export type ViewerImage = {
  /** Absolute URL of the original. */
  href: string
  /** The preview's current source, for images that are not uploads. */
  src: string
  name: string
  /** True for files uploaded to the Zulip server, which need credentials. */
  upload: boolean
}

type Viewer = { accountId: string; images: ViewerImage[]; index: number }

/** The open image viewer, or null. */
export const useImageViewer = create<{ current: Viewer | null }>(() => ({ current: null }))

export function openImageViewer(viewer: Viewer): void {
  useImageViewer.setState({ current: viewer })
}

export function closeImageViewer(): void {
  useImageViewer.setState({ current: null })
}

export function stepImageViewer(delta: number): void {
  useImageViewer.setState(({ current }) => {
    if (!current) return { current }
    const index = Math.min(current.images.length - 1, Math.max(0, current.index + delta))
    return { current: { ...current, index } }
  })
}

/**
 * Opens the viewer when a click lands on an inline image of a message.
 * Returns true when it handled the click.
 */
export function openImageFromClick(e: React.MouseEvent, accountId: string, realmUrl: string): boolean {
  const target = e.target as HTMLElement
  const clicked = target.closest('.message_inline_image')
  if (!clicked || !target.closest('img, a')) return false
  const content = clicked.closest('.zulip-content') ?? clicked.parentElement
  if (!content) return false

  const realm = new URL(realmUrl)
  const images: ViewerImage[] = []
  let index = 0
  for (const box of content.querySelectorAll<HTMLElement>('.message_inline_image')) {
    const a = box.querySelector<HTMLAnchorElement>('a[href]')
    const img = box.querySelector<HTMLImageElement>('img')
    if (!a || !img) continue
    const href = a.href
    let url: URL
    try {
      url = new URL(href)
    } catch {
      continue
    }
    if (box === clicked) index = images.length
    images.push({
      href,
      src: img.currentSrc || img.src || href,
      name: a.title || decodeURIComponent(url.pathname.split('/').pop() || 'image'),
      upload: url.origin === realm.origin && url.pathname.startsWith('/user_uploads/'),
    })
  }
  if (images.length === 0) return false
  e.preventDefault()
  openImageViewer({ accountId, images, index })
  return true
}
