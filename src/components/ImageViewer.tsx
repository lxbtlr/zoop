import { ChevronLeft, ChevronRight, Download, Minus, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { errorText } from '@/lib/format'
import { closeImageViewer, stepImageViewer, useImageViewer, type ViewerImage } from '@/lib/image-viewer'
import { cn } from '@/lib/utils'
import { platform } from '@/platform'
import { clientFor } from '@/state/actions'

const MIN_SCALE = 1
const MAX_SCALE = 8
/** Scale steps of the zoom buttons and keys. */
const STEP = 1.5

type View = { scale: number; x: number; y: number }
const FIT: View = { scale: 1, x: 0, y: 0 }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** `v` zoomed by `k` around the stage center. */
function zoomed(v: View, k: number): View {
  const scale = clamp(v.scale * k, MIN_SCALE, MAX_SCALE)
  return scale === MIN_SCALE ? FIT : { scale, x: v.x * (scale / v.scale), y: v.y * (scale / v.scale) }
}

/** `v` zoomed to `next`, keeping the point at (cx, cy) from the stage center in place. */
function zoomedAt(v: View, next: number, cx: number, cy: number): View {
  const scale = clamp(next, MIN_SCALE, MAX_SCALE)
  if (scale === MIN_SCALE) return FIT
  const k = scale / v.scale
  return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
}

/**
 * A full-window view of the images of one message. The image fits the
 * window at scale 1. The wheel, a pinch, the +/− keys and a double click
 * zoom; a drag pans a zoomed image. ← and → step through the message's
 * images; Esc closes.
 */
export function ImageViewer() {
  const viewer = useImageViewer((s) => s.current)
  if (!viewer) return null
  const image = viewer.images[viewer.index]
  return createPortal(
    <ViewerBody
      // A new image starts at the fit scale.
      key={`${viewer.index}:${image.href}`}
      accountId={viewer.accountId}
      image={image}
      index={viewer.index}
      count={viewer.images.length}
    />,
    document.body,
  )
}

function ViewerBody(props: { accountId: string; image: ViewerImage; index: number; count: number }) {
  const { accountId, image, index, count } = props
  const [url, setUrl] = useState<string | null>(image.upload ? null : image.src)
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View>(FIT)
  const stage = useRef<HTMLDivElement>(null)
  // The press that may become a drag. `backdrop`: it started outside the image.
  const press = useRef<{ x: number; y: number; startX: number; startY: number; backdrop: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  // Touch points on the stage, and the pinch that two of them make.
  const points = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ dist: number; view: View } | null>(null)

  // Uploads need the account's credentials: a blob URL on the desktop, a
  // temporary URL in a browser.
  useEffect(() => {
    if (!image.upload) return
    let live = true
    clientFor(accountId)
      ?.loadAuthenticated(image.href)
      .then((u) => live && setUrl(u))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [accountId, image])

  // The wheel zooms. React's wheel listener is passive, so the page would scroll.
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const cx = e.clientX - r.left - r.width / 2
      const cy = e.clientY - r.top - r.height / 2
      // A trackpad pinch comes as a wheel event with ctrlKey, in small steps.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))
      setView((v) => zoomedAt(v, v.scale * factor, cx, cy))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Keys go to the viewer only, before the app's shortcuts see them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const handled = ['Escape', 'ArrowLeft', 'ArrowRight', '+', '=', '-', '0'].includes(e.key)
      if (!handled) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') closeImageViewer()
      else if (e.key === 'ArrowLeft') stepImageViewer(-1)
      else if (e.key === 'ArrowRight') stepImageViewer(1)
      else if (e.key === '0') setView(FIT)
      else setView((v) => (e.key === '-' ? zoomed(v, 1 / STEP) : zoomed(v, STEP)))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  async function download() {
    if (!url) return
    try {
      const path = await platform.saveFile(url, image.name)
      if (path) toast.success(`Saved ${image.name} to Downloads`, { action: { label: 'Show', onClick: () => platform.revealFile(path) } })
    } catch (err) {
      toast.error('Download failed', { description: errorText(err) })
    }
  }

  return (
    <div role="dialog" aria-modal aria-label={image.name} className="fixed inset-0 z-[100] flex flex-col bg-black/90 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">
      <header className="flex h-12 shrink-0 items-center gap-1 px-3">
        <span className="min-w-0 truncate text-[0.8125rem] font-medium">{image.name}</span>
        {count > 1 && <span className="shrink-0 pl-2 text-[0.75rem] text-white/60 tabular-nums">{index + 1} / {count}</span>}
        <div className="ml-auto flex items-center gap-1">
          <ViewerButton label="Zoom out (−)" onClick={() => setView((v) => zoomed(v, 1 / STEP))} disabled={view.scale <= MIN_SCALE}>
            <Minus />
          </ViewerButton>
          <button
            onClick={() => setView(FIT)}
            title="Fit to window (0)"
            className="w-14 rounded-md py-1 text-center text-[0.75rem] text-white/70 tabular-nums hover:bg-white/10 hover:text-white"
          >
            {view.scale === 1 ? 'Fit' : `${Math.round(view.scale * 100)}%`}
          </button>
          <ViewerButton label="Zoom in (+)" onClick={() => setView((v) => zoomed(v, STEP))} disabled={view.scale >= MAX_SCALE}>
            <Plus />
          </ViewerButton>
          <ViewerButton label={platform.kind === 'web' ? 'Open the original in a new tab' : 'Download'} onClick={() => void download()} disabled={!url}>
            <Download />
          </ViewerButton>
          <ViewerButton label="Close (Esc)" onClick={closeImageViewer}>
            <X />
          </ViewerButton>
        </div>
      </header>

      <div
        ref={stage}
        className={cn('relative min-h-0 flex-1 touch-none overflow-hidden select-none', view.scale > 1 && 'cursor-grab', dragging && 'cursor-grabbing')}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          e.currentTarget.setPointerCapture(e.pointerId)
          if (points.current.size === 2) {
            // A second finger: a pinch, not a pan or a tap.
            const [a, b] = [...points.current.values()]
            pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), view }
            press.current = null
            return
          }
          // The target before the capture above: the image, or the backdrop around it.
          press.current = { x: view.x, y: view.y, startX: e.clientX, startY: e.clientY, backdrop: e.target === e.currentTarget }
        }}
        onPointerMove={(e) => {
          if (points.current.has(e.pointerId)) points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          const pz = pinch.current
          if (pz && points.current.size === 2) {
            const [a, b] = [...points.current.values()]
            const r = e.currentTarget.getBoundingClientRect()
            const cx = (a.x + b.x) / 2 - r.left - r.width / 2
            const cy = (a.y + b.y) / 2 - r.top - r.height / 2
            setView(zoomedAt(pz.view, (pz.view.scale * Math.hypot(a.x - b.x, a.y - b.y)) / pz.dist, cx, cy))
            return
          }
          const p = press.current
          if (!p) return
          const dx = e.clientX - p.startX
          const dy = e.clientY - p.startY
          if (!dragging && Math.abs(dx) + Math.abs(dy) > 3) setDragging(true)
          if (view.scale > 1 && (dragging || Math.abs(dx) + Math.abs(dy) > 3)) setView((v) => ({ ...v, x: p.x + dx, y: p.y + dy }))
        }}
        onPointerUp={(e) => {
          points.current.delete(e.pointerId)
          if (pinch.current) {
            if (points.current.size < 2) pinch.current = null
            return
          }
          const p = press.current
          press.current = null
          setDragging(false)
          if (!p) return
          const dx = e.clientX - p.startX
          const dy = e.clientY - p.startY
          // On a touch screen, a sideways swipe on a fitted image moves to the next or previous image.
          if (e.pointerType === 'touch' && view.scale === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            stepImageViewer(dx < 0 ? 1 : -1)
            return
          }
          // A click on the backdrop, without a drag, closes the viewer.
          if (p.backdrop && !dragging) closeImageViewer()
        }}
        onPointerCancel={(e) => {
          points.current.delete(e.pointerId)
          if (points.current.size < 2) pinch.current = null
          press.current = null
          setDragging(false)
        }}
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) return
          const r = e.currentTarget.getBoundingClientRect()
          const cx = e.clientX - r.left - r.width / 2
          const cy = e.clientY - r.top - r.height / 2
          setView((v) => (v.scale > 1 ? FIT : zoomedAt(v, 2.5, cx, cy)))
        }}
      >
        {failed ? (
          <p className="absolute inset-0 flex items-center justify-center text-white/70">The image did not load.</p>
        ) : !url ? (
          <p className="absolute inset-0 flex items-center justify-center text-white/50">Loading…</p>
        ) : (
          <img
            src={url}
            alt={image.name}
            draggable={false}
            onError={() => setFailed(true)}
            className={cn('absolute inset-0 m-auto max-h-full max-w-full object-contain p-4', view.scale === 1 && 'cursor-zoom-in')}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transition: dragging ? 'none' : 'transform 80ms ease-out' }}
          />
        )}

        {count > 1 && index > 0 && (
          <NavButton side="left" onClick={() => stepImageViewer(-1)} />
        )}
        {count > 1 && index < count - 1 && (
          <NavButton side="right" onClick={() => stepImageViewer(1)} />
        )}
      </div>
    </div>
  )
}

function ViewerButton(props: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      disabled={props.disabled}
      className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-4"
    >
      {props.children}
    </button>
  )
}

function NavButton({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight
  return (
    <button
      aria-label={side === 'left' ? 'Previous image (←)' : 'Next image (→)'}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white/80 hover:bg-black/70 hover:text-white',
        side === 'left' ? 'left-3' : 'right-3',
      )}
    >
      <Icon className="size-5" />
    </button>
  )
}
