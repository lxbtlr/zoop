import { EyeOff, Hash, Lock, Pin } from 'lucide-react'
import { useMemo } from 'react'
import { focusColumnComposer } from '@/lib/column-focus'
import { sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { cn } from '@/lib/utils'
import { revealTopic } from '@/state/actions'
import { allTopics } from '@/state/strip'
import { emptyPrefs, useApp, type Account } from '@/state/store'

const NO_PREFS = emptyPrefs()

/** Details for the selected channel: description and the full topic list. */
export function RightSidebar({ account }: { account: Account }) {
  const streamId = useApp((s) => s.activeStream[account.id] ?? null)
  const session = useApp((s) => s.sessions[account.id])
  const prefs = useApp((s) => (streamId == null ? NO_PREFS : (s.topicPrefs[account.id]?.[streamId] ?? NO_PREFS)))
  const focusedKey = useApp((s) => s.focusedTopic[account.id])
  const sub = streamId == null ? undefined : session?.subscriptions[streamId]

  const groups = useMemo(
    () => (streamId == null ? null : allTopics(session, streamId, prefs)),
    [session, streamId, prefs],
  )

  const rendered = sub?.rendered_description
  const description = useMemo(
    () => (rendered ? sanitizeServerHtml(rendered, account.realmUrl) : null),
    [rendered, account.realmUrl],
  )

  if (!sub || !groups) {
    return (
      <aside className="flex w-[264px] shrink-0 items-center justify-center pr-2 pb-2 text-muted-foreground">
        No channel selected
      </aside>
    )
  }

  const Icon = sub.invite_only ? Lock : Hash
  const open = (key: string) => {
    revealTopic(account.id, key)
    requestAnimationFrame(() => focusColumnComposer(key))
  }
  const rows = [
    ...groups.pinned.map((t) => ({ ...t, mark: 'pinned' as const })),
    ...groups.recent.map((t) => ({ ...t, mark: null })),
    ...groups.other.map((t) => ({ ...t, mark: 'off' as const })),
    ...groups.hidden.map((t) => ({ ...t, mark: 'hidden' as const })),
  ]

  return (
    <aside className="flex w-[264px] shrink-0 flex-col gap-4 overflow-y-auto pr-2 pb-2 pl-1">
      <div className="space-y-2 px-2">
        <div className="flex items-center gap-2 font-medium">
          <Icon className="size-4" style={{ color: sub.color }} strokeWidth={2.25} />
          <span className="truncate">{sub.name}</span>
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
        <div className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">Topics</div>
        <div className="space-y-px">
          {rows.map((t) => (
            <button
              key={t.key}
              onClick={() => open(t.key)}
              className={cn(
                'flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                t.key === focusedKey && 'bg-sidebar-accent text-sidebar-foreground',
                (t.mark === 'off' || t.mark === 'hidden') && 'text-muted-foreground',
                t.unread > 0 && 'font-medium text-sidebar-foreground',
              )}
            >
              {t.mark === 'pinned' && <Pin className="size-3 shrink-0 -rotate-45" />}
              {t.mark === 'hidden' && <EyeOff className="size-3 shrink-0" />}
              <span className={cn('truncate', t.name === '' && 'italic')}>{t.name || 'general chat'}</span>
              {t.unread > 0 && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{t.unread}</span>}
            </button>
          ))}
        </div>
      </div>
    </aside>
  )
}
