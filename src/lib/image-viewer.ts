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
 * Image markup in Zulip messages: a preview box around a link to the
 * original, or (from Markdown image syntax for uploads) an inline image
 * that names its original in `data-original-src`. Video previews use the
 * preview box too; they open their link instead.
 */
const IMAGE = '.message_inline_image:not(.youtube-video, .embed-video, .message_inline_video), img.inline-image'

/**
 * Opens the viewer when a click lands on an image of a message. The
 * viewer holds all images of that message, in order. Returns true when it
 * handled the click.
 */
export function openImageFromClick(e: React.MouseEvent, accountId: string, realmUrl: string): boolean {
  const target = e.target as HTMLElement
  const clicked = target.closest(IMAGE)
  if (!clicked || !target.closest('img, a')) return false
  const content = clicked.closest('.zulip-content') ?? clicked.parentElement
  if (!content) return false

  const realm = new URL(realmUrl)
  const images: ViewerImage[] = []
  let index = 0
  for (const el of content.querySelectorAll<HTMLElement>(IMAGE)) {
    const image = el instanceof HTMLImageElement ? inlineImage(el, realmUrl) : boxImage(el)
    if (!image) continue
    const url = new URL(image.href)
    if (el === clicked) index = images.length
    images.push({ ...image, upload: url.origin === realm.origin && url.pathname.startsWith('/user_uploads/') })
  }
  if (images.length === 0) return false
  e.preventDefault()
  openImageViewer({ accountId, images, index })
  return true
}

type Found = Omit<ViewerImage, 'upload'>

/** A preview box: the link names the original. */
function boxImage(box: HTMLElement): Found | null {
  const a = box.querySelector<HTMLAnchorElement>('a[href]')
  const img = box.querySelector<HTMLImageElement>('img')
  if (!a || !img || !URL.canParse(a.href)) return null
  return { href: a.href, src: img.currentSrc || img.src || a.href, name: a.title || fileName(a.href) }
}

/** An inline image: `data-original-src` names the original, relative to the server. */
function inlineImage(img: HTMLImageElement, realmUrl: string): Found | null {
  const original = img.dataset.originalSrc
  if (!original || !URL.canParse(original, realmUrl)) return null
  const href = new URL(original, realmUrl).toString()
  return { href, src: img.currentSrc || img.src || href, name: img.alt || fileName(href) }
}

const fileName = (href: string) => decodeURIComponent(new URL(href).pathname.split('/').pop() || 'image')
