import { Filter, Loader2 } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { UserAvatar } from '@/components/shell/Identity'
import { formatDay, formatTime, sameDay } from '@/lib/format'
import { sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { cn } from '@/lib/utils'
import type { NarrowState } from '@/state/store'
import type { Message, User } from '@/zulip/types'

/** Messages from one sender within this window share one header. */
const GROUP_WINDOW_S = 5 * 60
/** Distance from the top, in pixels, that starts a load of older messages. */
const LOAD_OLDER_THRESHOLD = 300

type Props = {
  realmUrl: string
  narrow: NarrowState | undefined
  messages: Record<number, Message>
  users: Record<number, User>
  /** True when the column shows one topic, so topic headers are redundant. */
  singleTopic: boolean
  onLoadOlder: () => void
  onPickTopic?: (topic: string) => void
  onFilterTopic?: (topic: string) => void
}

export function MessageList(props: Props) {
  const { narrow, messages, users, realmUrl, singleTopic, onLoadOlder } = props
  const scrollRef = useRef<HTMLDivElement>(null)

  const items = useMemo(() => (narrow?.ids ?? []).map((id) => messages[id]).filter(Boolean), [narrow?.ids, messages])

  const maybeLoadOlder = useCallback(() => {
    const el = scrollRef.current
    if (!el || !narrow || narrow.loading || narrow.foundOldest) return
    // The scroller is column-reverse: scrollTop is 0 at the bottom and
    // negative above it.
    const fromTop = el.scrollHeight - el.clientHeight + el.scrollTop
    if (fromTop < LOAD_OLDER_THRESHOLD) onLoadOlder()
  }, [narrow, onLoadOlder])

  // Fill the column when the first page is shorter than the viewport.
  useEffect(maybeLoadOlder, [maybeLoadOlder, items.length])

  return (
    <div
      ref={scrollRef}
      onScroll={maybeLoadOlder}
      onClick={openExternalLink}
      className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overflow-x-hidden"
    >
      <div className="flex flex-col pb-2">
        {narrow?.foundOldest && items.length > 0 && (
          <div className="px-4 pt-6 pb-2 text-center text-xs text-muted-foreground">Start of history</div>
        )}
        {narrow?.loading && (
          <div className="flex justify-center py-4 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
          </div>
        )}
        {narrow?.error && <div className="px-4 py-3 text-destructive">{narrow.error}</div>}
        {narrow && !narrow.loading && items.length === 0 && !narrow.error && (
          <div className="px-4 py-10 text-center text-muted-foreground">No messages yet.</div>
        )}

        {items.map((m, i) => {
          const prev = items[i - 1]
          const newDay = !prev || !sameDay(prev.timestamp, m.timestamp)
          const newTopic = !singleTopic && (!prev || newDay || prev.subject !== m.subject)
          const grouped =
            !!prev &&
            !newDay &&
            !newTopic &&
            prev.sender_id === m.sender_id &&
            m.timestamp - prev.timestamp < GROUP_WINDOW_S
          return (
            <div key={m.id}>
              {newDay && <DayDivider timestamp={m.timestamp} />}
              {newTopic && (
                <TopicHeader
                  topic={m.subject}
                  onPick={() => props.onPickTopic?.(m.subject)}
                  onFilter={() => props.onFilterTopic?.(m.subject)}
                />
              )}
              <MessageRow
                message={m}
                sender={users[m.sender_id]}
                grouped={grouped}
                realmUrl={realmUrl}
                onPickTopic={props.onPickTopic}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DayDivider({ timestamp }: { timestamp: number }) {
  return (
    <div className="flex items-center gap-3 px-4 pt-4 pb-1">
      <div className="h-px flex-1 bg-border" />
      <span className="text-[11px] font-medium text-muted-foreground">{formatDay(timestamp)}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  )
}

function TopicHeader({ topic, onPick, onFilter }: { topic: string; onPick: () => void; onFilter: () => void }) {
  return (
    <div className="group/topic flex items-center gap-1 px-4 pt-3 pb-0.5">
      <button
        onClick={onPick}
        title="Reply in this topic"
        className="min-w-0 truncate rounded px-1 -mx-1 text-[12px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        {topic === '' ? <em>general chat</em> : topic}
      </button>
      <button
        onClick={onFilter}
        title="Show only this topic"
        className="invisible rounded p-0.5 text-muted-foreground group-hover/topic:visible hover:bg-accent hover:text-foreground"
      >
        <Filter className="size-3" />
      </button>
    </div>
  )
}

const MessageRow = memo(function MessageRow(props: {
  message: Message
  sender: User | undefined
  grouped: boolean
  realmUrl: string
  onPickTopic?: (topic: string) => void
}) {
  const { message: m, sender, grouped, realmUrl } = props
  const html = useMemo(() => sanitizeServerHtml(m.content, realmUrl), [m.content, realmUrl])
  const avatar = sender?.avatar_url ?? m.avatar_url
  const avatarUrl = avatar ? new URL(avatar, realmUrl).toString() : null
  const name = sender?.full_name ?? m.sender_full_name

  return (
    <div
      className={cn('group/msg relative flex gap-2.5 px-4 hover:bg-white/[0.025]', grouped ? 'py-0.5' : 'pt-2 pb-0.5')}
      onDoubleClick={() => props.onPickTopic?.(m.subject)}
    >
      <div className="w-8 shrink-0">
        {grouped ? (
          <span className="invisible block pt-[3px] text-right text-[10px] leading-5 text-muted-foreground tabular-nums group-hover/msg:visible">
            {formatTime(m.timestamp).replace(/\s?[AP]M$/i, '')}
          </span>
        ) : (
          <UserAvatar src={avatarUrl} name={name} className="mt-0.5" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="flex items-baseline gap-2">
            <span className="truncate text-[13px] font-medium">{name}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{formatTime(m.timestamp)}</span>
          </div>
        )}
        <div className="zulip-content" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  )
})
