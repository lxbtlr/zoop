import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { actionsFor, labelFor, runAction, shortcutFor } from '@/actions/registry'
import { targetsAt } from '@/actions/resolve'
import type { Target } from '@/actions/types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { loadEmoji, QUICK_REACTIONS, type EmojiEntry } from '@/state/emoji'
import { hasReacted, toggleReaction } from '@/state/message-ops'
import { dmTitle, useApp } from '@/state/store'
import { cn } from '@/lib/utils'

/** How long a touch must rest to open the menu. */
const LONG_PRESS_MS = 450

type MenuState = { open: boolean; x: number; y: number; targets: Target[] }

const useMenu = create<MenuState>(() => ({ open: false, x: 0, y: 0, targets: [] }))

/** Opens the action menu for these targets at a viewport position. */
export function openMenu(targets: Target[], x: number, y: number): void {
  if (targets.length) useMenu.setState({ open: true, x, y, targets })
}

/**
 * The one menu for right-clicks in the app. It replaces the web view's menu
 * everywhere but in text fields, which keep spelling and paste.
 */
export function ContextMenuHost() {
  const { open, x, y, targets } = useMenu()

  useEffect(() => {
    function onContextMenu(e: MouseEvent) {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, [contenteditable="true"]')) return
      e.preventDefault()
      openMenu(targetsAt(el), e.clientX, e.clientY)
    }
    document.addEventListener('contextmenu', onContextMenu)
    return () => document.removeEventListener('contextmenu', onContextMenu)
  }, [])

  // Touch screens have no right click: a long press opens the menu. Only
  // touches start it, so a mouse never does.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let start = { x: 0, y: 0 }
    let fired = false
    const cancel = () => clearTimeout(timer)
    function onStart(e: TouchEvent) {
      cancel()
      fired = false
      if (e.touches.length !== 1) return
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, [contenteditable="true"]') || targetsAt(el).length === 0) return
      const t = e.touches[0]
      start = { x: t.clientX, y: t.clientY }
      timer = setTimeout(() => {
        fired = true
        navigator.vibrate?.(10)
        openMenu(targetsAt(el), start.x, start.y)
      }, LONG_PRESS_MS)
    }
    function onMove(e: TouchEvent) {
      const t = e.touches[0]
      if (t && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) cancel()
    }
    function onEnd(e: TouchEvent) {
      cancel()
      // The press opened the menu; the touch's click must not also act.
      if (fired) e.preventDefault()
      fired = false
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', cancel)
    return () => {
      cancel()
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', cancel)
    }
  }, [])

  return (
    <DropdownMenu open={open} onOpenChange={(o) => useMenu.setState({ open: o })}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: x, top: y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60" onCloseAutoFocus={(e) => e.preventDefault()}>
        {targets.map((t, i) => (
          <TargetSection key={i} target={t} first={i === 0} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TargetSection({ target, first }: { target: Target; first: boolean }) {
  const actions = actionsFor(target)
  if (actions.length === 0) return null
  const title = sectionTitle(target)
  return (
    <>
      {!first && <DropdownMenuSeparator />}
      {target.kind === 'message' && <QuickReactions target={target} />}
      {title && <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">{title}</DropdownMenuLabel>}
      {actions.map((a) => {
        const Icon = a.icon
        return (
          <DropdownMenuItem
            key={a.id}
            variant={a.destructive ? 'destructive' : 'default'}
            onSelect={() => void runAction(a, target as never)}
          >
            {Icon && <Icon />}
            {labelFor(a, target)}
            {shortcutFor(a) && <DropdownMenuShortcut>{shortcutFor(a)}</DropdownMenuShortcut>}
          </DropdownMenuItem>
        )
      })}
    </>
  )
}

function sectionTitle(t: Target): string | null {
  if (t.kind === 'selection' || t.kind === 'link') return null
  const session = useApp.getState().sessions[t.accountId]
  switch (t.kind) {
    case 'message':
      return `Message from ${t.message.sender_full_name}`
    case 'column':
      return t.entry.narrow.kind === 'dm' ? dmTitle(session, t.entry.narrow.userIds) : t.entry.title || 'general chat'
    case 'channel':
      return `#${session?.subscriptions[t.streamId]?.name ?? ''}`
    case 'user':
      return session?.users[t.userId]?.full_name ?? null
  }
}

/** One-click reactions at the top of a message's menu. */
function QuickReactions({ target }: { target: Extract<Target, { kind: 'message' }> }) {
  const quick = useQuickEmoji(target.accountId)
  if (quick.length === 0) return null
  return (
    <div className="flex gap-0.5 px-1 pt-0.5 pb-1">
      {quick.map((e) => (
        <DropdownMenuItem
          key={e.code}
          title={`:${e.name}:`}
          onSelect={() => void toggleReaction(target.accountId, target.message, e)}
          className={cn(
            'size-8 justify-center p-0 text-[1.0625rem]',
            hasReacted(target.message, target.accountId, e) && 'bg-sky-500/15',
          )}
        >
          {e.glyph}
        </DropdownMenuItem>
      ))}
    </div>
  )
}

/** The quick-reaction emoji, once the server's emoji table has loaded. */
export function useQuickEmoji(accountId: string): EmojiEntry[] {
  const [quick, setQuick] = useState<EmojiEntry[]>([])
  useEffect(() => {
    let live = true
    void loadEmoji(accountId).then((all) => {
      if (!live) return
      const byName = new Map(all.map((e) => [e.name, e]))
      setQuick(QUICK_REACTIONS.map((n) => byName.get(n)).filter((e): e is EmojiEntry => !!e))
    })
    return () => {
      live = false
    }
  }, [accountId])
  return quick
}
