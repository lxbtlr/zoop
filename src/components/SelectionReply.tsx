import { Quote } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { quoteAndReply } from '@/actions/registry'
import { targetOf } from '@/actions/resolve'
import type { TargetOf } from '@/actions/types'

type Shown = { target: TargetOf<'message'>; text: string; x: number; y: number; below: boolean }

/** Space between the selection and the button, in px. */
const GAP = 6
/** Height of the button, in px: below this much room above the selection, it shows below. */
const BUTTON_HEIGHT = 28

/** The message whose content holds all of the selection, and the selected text. */
function selectedPart(): { target: TargetOf<'message'>; text: string; rect: DOMRect } | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const text = sel.toString().trim()
  if (!text) return null
  const range = sel.getRangeAt(0)
  const node = range.commonAncestorContainer
  const el = node instanceof Element ? node : node.parentElement
  // The common ancestor is inside one message's content only when the selection stays in it.
  if (!el?.closest('.zulip-content')) return null
  const row = el.closest<HTMLElement>('[data-ctx="message"]')
  const target = row && targetOf(row)
  if (target?.kind !== 'message') return null
  return { target, text, rect: range.getBoundingClientRect() }
}

/** A button above text selected in a message: it quotes that text in a reply. */
export function SelectionReply() {
  const [shown, setShown] = useState<Shown | null>(null)

  useEffect(() => {
    // The button shows when a selection ends, not while the pointer drags it.
    const show = () => {
      const part = selectedPart()
      if (!part) return setShown(null)
      const below = part.rect.top < BUTTON_HEIGHT + GAP
      setShown({
        target: part.target,
        text: part.text,
        x: part.rect.left + part.rect.width / 2,
        y: below ? part.rect.bottom + GAP : part.rect.top - GAP,
        below,
      })
    }
    const onPointerUp = () => setTimeout(show, 0)
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShown(null)
      else if (e.shiftKey) show()
    }
    const onSelectionChange = () => {
      if (window.getSelection()?.isCollapsed) setShown(null)
    }
    const hide = () => setShown(null)
    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('keyup', onKeyUp)
    document.addEventListener('selectionchange', onSelectionChange)
    // The button stays where it is; the text under it moves with a scroll.
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('keyup', onKeyUp)
      document.removeEventListener('selectionchange', onSelectionChange)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [])

  if (!shown) return null
  return (
    <button
      type="button"
      // Keep the selection while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const { target, text } = shown
        setShown(null)
        window.getSelection()?.removeAllRanges()
        quoteAndReply(target, text).catch((err) =>
          toast.error('Quote failed', { description: err instanceof Error ? err.message : String(err) }),
        )
      }}
      className="fixed z-50 flex h-7 items-center gap-1.5 rounded-md border bg-popover px-2.5 text-[0.75rem] font-medium shadow-lg animate-in fade-in-0 zoom-in-95 hover:bg-accent"
      style={{ left: shown.x, top: shown.y, transform: `translate(-50%, ${shown.below ? '0' : '-100%'})` }}
    >
      <Quote className="size-3.5" />
      Reply to selection
    </button>
  )
}
