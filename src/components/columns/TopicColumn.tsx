import { EyeOff, Pin, PinOff } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { registerColumn } from '@/lib/column-focus'
import { cn } from '@/lib/utils'
import {
  ensureNarrow,
  focusTopic,
  hideTopic,
  loadOlder,
  markNarrowRead,
  pinTopic,
  sendStreamMessage,
  unpinTopic,
} from '@/state/actions'
import { narrowKey } from '@/state/narrow'
import type { StripEntry } from '@/state/strip'
import { useApp, type Account } from '@/state/store'
import { Composer } from './Composer'
import { MessageList } from './MessageList'

export const COLUMN_WIDTH = 380

const EMPTY = {}

export const TopicColumn = memo(function TopicColumn(props: {
  account: Account
  streamId: number
  streamName: string
  color: string | undefined
  entry: StripEntry
  focused: boolean
  scrollRoot: HTMLElement | null
}) {
  const { account, streamId, entry, focused } = props
  const accountId = account.id
  const spec = useMemo(() => ({ streamId, topic: entry.name }), [streamId, entry.name])
  const key = narrowKey(spec)

  const status = useApp((s) => s.sessions[accountId]?.status)
  const narrow = useApp((s) => s.sessions[accountId]?.narrows[key])
  const messages = useApp((s) => s.sessions[accountId]?.messages)
  const users = useApp((s) => s.sessions[accountId]?.users)

  const rootRef = useRef<HTMLElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const seen = useSeen(rootRef, props.scrollRoot)

  useEffect(() => {
    if (!rootRef.current) return
    return registerColumn(entry.key, { root: rootRef.current, composer: composerRef.current })
  }, [entry.key])

  useEffect(() => {
    if (seen && status === 'live' && !narrow) void ensureNarrow(accountId, spec)
  }, [seen, status, narrow, accountId, spec])

  // Messages in the focused column count as read while the window has focus.
  useEffect(() => {
    if (!focused || !narrow?.foundNewest) return
    const mark = () => document.hasFocus() && markNarrowRead(accountId, spec)
    mark()
    window.addEventListener('focus', mark)
    return () => window.removeEventListener('focus', mark)
  }, [focused, narrow?.ids, narrow?.foundNewest, accountId, spec])

  const onLoadOlder = useCallback(() => void loadOlder(accountId, spec), [accountId, spec])
  const onFocus = useCallback(() => focusTopic(accountId, entry.key), [accountId, entry.key])
  const title = entry.name === '' ? 'general chat' : entry.name

  return (
    <section
      ref={rootRef}
      onPointerDownCapture={onFocus}
      className={cn(
        'relative flex h-full shrink-0 snap-start flex-col border-r transition-colors',
        focused && 'bg-white/[0.018]',
      )}
      style={{ width: COLUMN_WIDTH }}
    >
      <div
        className={cn('absolute inset-x-0 top-0 h-[2px] transition-opacity', focused ? 'opacity-100' : 'opacity-0')}
        style={{ backgroundColor: props.color ?? 'var(--ring)' }}
      />

      <header className="group/header flex h-10 shrink-0 items-center gap-1.5 border-b pr-2 pl-3.5">
        {entry.pinned && <Pin className="size-3 shrink-0 -rotate-45 text-muted-foreground" />}
        <span className={cn('truncate text-[13px] font-medium', entry.name === '' && 'italic')} title={title}>
          {title}
        </span>
        {entry.unread > 0 && (
          <span className="rounded-full bg-sky-500/15 px-1.5 text-[11px] font-medium text-sky-300 tabular-nums">
            {entry.unread}
          </span>
        )}
        <div className="ml-auto flex items-center opacity-0 transition-opacity group-hover/header:opacity-100">
          <HeaderButton
            label={entry.pinned ? 'Unpin topic' : 'Pin topic'}
            onClick={() => (entry.pinned ? unpinTopic(accountId, entry.key) : pinTopic(accountId, entry.key))}
          >
            {entry.pinned ? <PinOff /> : <Pin />}
          </HeaderButton>
          <HeaderButton label="Hide topic" onClick={() => hideTopic(accountId, entry.key)}>
            <EyeOff />
          </HeaderButton>
        </div>
      </header>

      <MessageList
        realmUrl={account.realmUrl}
        narrow={narrow}
        messages={messages ?? EMPTY}
        users={users ?? EMPTY}
        singleTopic
        onLoadOlder={onLoadOlder}
      />

      <Composer
        ref={composerRef}
        placeholder={`Reply in ${title}`}
        onFocus={onFocus}
        onSend={(content) => sendStreamMessage(accountId, streamId, entry.name, content)}
      />
    </section>
  )
})

function HeaderButton(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={props.label}
          onClick={props.onClick}
          className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
        >
          {props.children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{props.label}</TooltipContent>
    </Tooltip>
  )
}

/** True once the element comes within one column width of the visible strip. */
function useSeen(ref: React.RefObject<HTMLElement | null>, root: HTMLElement | null): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (seen || !el || !root) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSeen(true)
      },
      { root, rootMargin: `0px ${COLUMN_WIDTH}px` },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, root, seen])
  return seen
}
