import { ChevronsLeft, EyeOff, Hash, Lock, MessagesSquare, Pin } from 'lucide-react'
import { useMemo } from 'react'
import { focusColumnComposer } from '@/lib/column-focus'
import { sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { cn } from '@/lib/utils'
import { revealColumn } from '@/state/actions'
import { computeStrip, viewEntries } from '@/state/strip'
import { emptyPrefs, useApp, viewStreamId, type Account } from '@/state/store'

const NO_PREFS = emptyPrefs()

/** Details for the selected view: description, and every column it can show. */
export function RightSidebar({ account }: { account: Account }) {
  const view = useApp((s) => s.activeView[account.id] ?? null)
  const session = useApp((s) => s.sessions[account.id])
  const prefs = useApp((s) => (view ? (s.columnPrefs[account.id]?.[view] ?? NO_PREFS) : NO_PREFS))
  const focusedKey = useApp((s) => s.focusedColumn[account.id])
  const streamId = viewStreamId(view)
  const sub = streamId === null ? undefined : session?.subscriptions[streamId]

  const rows = useMemo(() => {
    if (!view) return []
    const inStrip = new Set(computeStrip(session, view, prefs).map((e) => e.key))
    const hidden = new Set(prefs.hidden)
    return viewEntries(session, view, prefs).map((e) => ({
      ...e,
      state: hidden.has(e.key) ? ('hidden' as const) : inStrip.has(e.key) ? ('shown' as const) : ('off' as const),
    }))
  }, [session, view, prefs])

  const rendered = sub?.rendered_description
  const description = useMemo(
    () => (rendered ? sanitizeServerHtml(rendered, account.realmUrl) : null),
    [rendered, account.realmUrl],
  )

  if (!view) {
    return (
      <aside className="flex w-[264px] shrink-0 items-center justify-center pr-2 pb-2 text-muted-foreground">
        Nothing selected
      </aside>
    )
  }

  const Icon = streamId === null ? MessagesSquare : sub?.invite_only ? Lock : Hash
  const open = (key: string) => {
    revealColumn(account.id, key)
    requestAnimationFrame(() => focusColumnComposer(key))
  }

  return (
    <aside className="flex w-[264px] shrink-0 flex-col gap-4 overflow-y-auto pr-2 pb-2 pl-1">
      <div className="space-y-2 px-2">
        <div className="flex items-center gap-2 font-medium">
          <Icon className="size-4" style={{ color: sub?.color }} strokeWidth={2.25} />
          <span className="truncate">{streamId === null ? 'Direct messages' : sub?.name}</span>
        </div>
        {description && (
          <div
            className="zulip-content text-muted-foreground"
            onClick={openExternalLink}
            dangerouslySetInnerHTML={{ __html: description }}
          />
        )}
      </div>

      <div>
        <div className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
          {streamId === null ? 'Conversations' : 'Topics'}
        </div>
        <div className="space-y-px">
          {rows.map((r) => (
            <button
              key={r.key}
              onClick={() => open(r.key)}
              className={cn(
                'flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                r.key === focusedKey && 'bg-sidebar-accent text-sidebar-foreground',
                r.state !== 'shown' && 'text-muted-foreground',
                r.unread > 0 && 'font-medium text-sidebar-foreground',
              )}
            >
              {r.pinned && <Pin className="size-3 shrink-0 -rotate-45" />}
              {r.collapsed && <ChevronsLeft className="size-3 shrink-0" />}
              {r.state === 'hidden' && <EyeOff className="size-3 shrink-0" />}
              <span className={cn('truncate', r.title === '' && 'italic')}>{r.title || 'general chat'}</span>
              {r.unread > 0 && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{r.unread}</span>}
            </button>
          ))}
        </div>
      </div>
    </aside>
  )
}
