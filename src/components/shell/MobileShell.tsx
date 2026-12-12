import { useEffect, useRef, useState } from 'react'
import { CommandPalette } from '@/components/CommandPalette'
import { Strip } from '@/components/columns/Strip'
import { closeDrawer, openDrawer, useDrawer } from '@/lib/mobile'
import { cn } from '@/lib/utils'
import type { Account } from '@/state/store'
import { LeftSidebar } from './LeftSidebar'
import { RightSidebar } from './RightSidebar'

type Side = 'left' | 'right'

/** Touches that start this close to a screen edge can open that edge's drawer. */
const EDGE = 24
/** Drawer width: most of the screen, as in native apps. */
const drawerWidth = () => Math.min(window.innerWidth * 0.85, 320)

/** A drawer swipe in progress: the drawer follows the finger. */
type Drag = { side: Side; opening: boolean; dx: number }

/**
 * The mobile layout: one conversation fills the screen, and the sidebars
 * are drawers over it. A swipe from the left edge opens the sidebar, one
 * from the right edge the people list; a swipe back, a tap on the dimmed
 * conversation or navigation in the drawer closes it.
 */
export function MobileShell({ account }: { account: Account }) {
  const open = useDrawer((s) => s.open)
  const [drag, setDrag] = useState<Drag | null>(null)
  const root = useRef<HTMLDivElement>(null)

  // Native listeners: a drawer swipe must stop the page from scrolling, and
  // React's touch listeners are passive.
  useEffect(() => {
    const el = root.current
    if (!el) return
    let start: { x: number; y: number; t: number; side: Side; opening: boolean } | null = null
    let tracking = false
    let dx = 0

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      const current = useDrawer.getState().open
      if (current) start = { x, y, t: e.timeStamp, side: current, opening: false }
      else if (x < EDGE) start = { x, y, t: e.timeStamp, side: 'left', opening: true }
      else if (x > window.innerWidth - EDGE) start = { x, y, t: e.timeStamp, side: 'right', opening: true }
      else start = null
      tracking = false
      dx = 0
    }
    const onMove = (e: TouchEvent) => {
      if (!start) return
      const t = e.touches[0]
      dx = t.clientX - start.x
      const dy = t.clientY - start.y
      if (!tracking) {
        // A mostly vertical move is a scroll, not a swipe.
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
          start = null
          return
        }
        if (Math.abs(dx) < 8) return
        tracking = true
      }
      e.preventDefault()
      setDrag({ side: start.side, opening: start.opening, dx })
    }
    const onEnd = (e: TouchEvent) => {
      const s = start
      start = null
      if (!s || !tracking) return
      tracking = false
      setDrag(null)
      const width = drawerWidth()
      // Toward the open position is positive.
      const toward = s.side === 'left' ? dx : -dx
      const velocity = toward / Math.max(1, e.timeStamp - s.t)
      const travelled = s.opening ? toward : -toward
      const decided = travelled > width / 3 || Math.abs(velocity) > 0.5
      if (s.opening && decided && toward > 0) openDrawer(s.side)
      else if (!s.opening && decided && toward < 0) closeDrawer()
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  // Escape closes a drawer, as a back gesture would.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div ref={root} className="relative flex h-full flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <main className="flex min-h-0 flex-1 flex-col">
        <Strip account={account} />
      </main>
      <Drawer side="left" open={open === 'left'} drag={drag}>
        <LeftSidebar account={account} className="h-full w-full pt-[calc(env(safe-area-inset-top)+0.5rem)] pr-2" />
      </Drawer>
      <Drawer side="right" open={open === 'right'} drag={drag}>
        <RightSidebar account={account} className="h-full w-full pt-[calc(env(safe-area-inset-top)+0.5rem)] pl-2" />
      </Drawer>
      <CommandPalette account={account} />
    </div>
  )
}

/** A sidebar that slides over the conversation, with a dimmed backdrop. */
function Drawer(props: { side: Side; open: boolean; drag: Drag | null; children: React.ReactNode }) {
  const { side, open } = props
  const drag = props.drag?.side === side ? props.drag : null
  const width = drawerWidth()
  // How far open the drawer is, from 0 to 1.
  let progress = open ? 1 : 0
  if (drag) {
    const toward = side === 'left' ? drag.dx : -drag.dx
    progress = Math.min(1, Math.max(0, (drag.opening ? 0 : 1) + toward / width))
  }
  const offset = (1 - progress) * width * (side === 'left' ? -1 : 1)
  const visible = progress > 0

  return (
    <>
      <div
        aria-hidden
        onClick={closeDrawer}
        className={cn('fixed inset-0 z-40 bg-black', !drag && 'transition-opacity duration-200', !visible && 'pointer-events-none')}
        style={{ opacity: progress * 0.5 }}
      />
      <div
        // A dialog only while it shows, so that hidden drawers do not count as open layers.
        role={visible ? 'dialog' : undefined}
        aria-label={side === 'left' ? 'Sidebar' : 'People'}
        aria-hidden={!visible}
        className={cn(
          'fixed inset-y-0 z-50 flex bg-shell pb-[env(safe-area-inset-bottom)] shadow-2xl',
          side === 'left' ? 'left-0 border-r' : 'right-0 border-l',
          !drag && 'transition-transform duration-200 ease-out',
          !visible && 'invisible',
        )}
        style={{ width, transform: `translateX(${offset}px)` }}
      >
        {props.children}
      </div>
    </>
  )
}
