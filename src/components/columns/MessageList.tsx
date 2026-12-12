import { ArrowDown, Loader2 } from 'lucide-react'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { UserAvatar } from '@/components/shell/Identity'
import { formatDay, formatTime, sameDay } from '@/lib/format'
import { AUTH_SRC_ATTR, sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { cn } from '@/lib/utils'
import { clientFor } from '@/state/actions'
import type { NarrowState } from '@/state/store'
import type { Message, User } from '@/zulip/types'

/** Messages from one sender within this window share one header. */
const GROUP_WINDOW_S = 5 * 60
/** Distance from the top, in pixels, that starts a load of older messages. */
const LOAD_OLDER_THRESHOLD = 300
/** Distance from the bottom, in pixels, that still counts as "at the bottom". */
const STICK_THRESHOLD = 48

type Props = {
  accountId: string
  realmUrl: string
  selfId: number
  narrow: NarrowState | undefined
  messages: Record<number, Message>
  users: Record<number, User>
  onLoadOlder: () => void
}

export function MessageList(props: Props) {
  const { narrow, messages, users, realmUrl, onLoadOlder, selfId } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const items = useMemo(() => (narrow?.ids ?? []).map((id) => messages[id]).filter(Boolean), [narrow?.ids, messages])

  // Scroll state lives in refs: it changes on each scroll event and must not
  // cause renders.
  const stuck = useRef(true)
  const prev = useRef<{ first?: number; last?: number; height: number }>({ height: 0 })
  const [newCount, setNewCount] = useState(0)

  const toBottom = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    stuck.current = true
    setNewCount(0)
  }, [])

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD
    if (stuck.current) setNewCount(0)
    if (el.scrollTop < LOAD_OLDER_THRESHOLD && narrow && !narrow.loading && !narrow.foundOldest) onLoadOlder()
  }, [narrow, onLoadOlder])

  // Before paint: keep the reading position, or follow the bottom.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const first = items[0]?.id
    const last = items.at(-1)?.id
    const p = prev.current

    const prepended = p.first !== undefined && first !== undefined && first < p.first
    const appended = p.last === undefined ? [] : items.filter((m) => m.id > p.last!)
    const ownMessage = appended.some((m) => m.sender_id === selfId)

    if (stuck.current || ownMessage) {
      el.scrollTop = el.scrollHeight
      stuck.current = true
    } else if (prepended) {
      el.scrollTop += el.scrollHeight - p.height
    }
    if (!stuck.current && appended.length) setNewCount((n) => n + appended.length)

    prev.current = { first, last, height: el.scrollHeight }
  }, [items, selfId])

  // Content that grows later (images, embeds) keeps a stuck column at the bottom.
  useEffect(() => {
    const el = scrollRef.current
    const content = contentRef.current
    if (!el || !content) return
    const observer = new ResizeObserver(() => {
      if (stuck.current) el.scrollTop = el.scrollHeight
      prev.current.height = el.scrollHeight
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  // A first page that is shorter than the column loads more at once.
  useEffect(() => {
    const el = scrollRef.current
    if (el && narrow?.foundNewest && !narrow.loading && !narrow.foundOldest && el.scrollHeight <= el.clientHeight) {
      onLoadOlder()
    }
  }, [narrow, onLoadOlder])

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onClick={openExternalLink}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
      >
        <div ref={contentRef} className="flex flex-col pb-2">
          {narrow?.foundOldest && items.length > 0 && (
            <div className="px-4 pt-6 pb-2 text-center text-xs text-muted-foreground">Start of conversation</div>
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
            const before = items[i - 1]
            const newDay = !before || !sameDay(before.timestamp, m.timestamp)
            const grouped =
              !!before && !newDay && before.sender_id === m.sender_id && m.timestamp - before.timestamp < GROUP_WINDOW_S
            return (
              <div key={m.id}>
                {newDay && <DayDivider timestamp={m.timestamp} />}
                <MessageRow
                  accountId={props.accountId}
                  message={m}
                  sender={users[m.sender_id]}
                  grouped={grouped}
                  realmUrl={realmUrl}
                />
              </div>
            )
          })}
        </div>
      </div>

      {newCount > 0 && (
        <button
          onClick={toBottom}
          className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-popover px-3 py-1 text-xs font-medium shadow-lg animate-in fade-in-0 slide-in-from-bottom-1 hover:bg-accent"
        >
          <ArrowDown className="size-3" />
          {newCount} new
        </button>
      )}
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

const MessageRow = memo(function MessageRow(props: {
  accountId: string
  message: Message
  sender: User | undefined
  grouped: boolean
  realmUrl: string
}) {
  const { message: m, sender, grouped, realmUrl, accountId } = props
  const html = useMemo(() => sanitizeServerHtml(m.content, realmUrl), [m.content, realmUrl])
  const contentRef = useRef<HTMLDivElement>(null)
  const avatar = sender?.avatar_url ?? m.avatar_url
  const avatarUrl = avatar ? new URL(avatar, realmUrl).toString() : null
  const name = sender?.full_name ?? m.sender_full_name

  // Uploaded images need the account's credentials.
  useEffect(() => {
    const client = clientFor(accountId)
    if (!client || !contentRef.current) return
    for (const img of contentRef.current.querySelectorAll<HTMLImageElement>(`img[${AUTH_SRC_ATTR}]`)) {
      client
        .loadAuthenticated(img.getAttribute(AUTH_SRC_ATTR)!)
        .then((blobUrl) => {
          img.src = blobUrl
        })
        .catch(() => img.classList.add('zoop-image-failed'))
    }
  }, [html, accountId])

  return (
    <div className={cn('group/msg relative flex gap-2.5 px-4 hover:bg-white/[0.025]', grouped ? 'py-0.5' : 'pt-2 pb-0.5')}>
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
        <div ref={contentRef} className="zulip-content" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  )
})
