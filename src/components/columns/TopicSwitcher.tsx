import { Check, ChevronDown, LineSquiggle, MessagesSquare, Rss } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { revealColumn } from '@/state/actions'
import { emptyPrefs, useApp, viewStreamId } from '@/state/store'
import { viewEntries, type StripEntry } from '@/state/strip'

const NO_PREFS = emptyPrefs()

/** Entries the list renders at most. A search narrows the rest. */
const LIMIT = 50

/**
 * The title of the column in the focus layout, as a menu of the view's
 * other conversations: the channel's topics, the DMs, or the conversations
 * of Inbox and Recent. Picking one shows it.
 */
export function TopicSwitcher(props: { accountId: string; current: string; title: string; className?: string }) {
  const { accountId } = props
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const view = useApp((s) => s.activeView[accountId] ?? null)
  const prefs = useApp((s) => (view ? s.columnPrefs[accountId]?.[view] : undefined) ?? NO_PREFS)
  // The session only while open: the list needs no updates while closed.
  const session = useApp((s) => (open ? s.sessions[accountId] : undefined))

  const entries = useMemo(() => (session && view ? viewEntries(session, view, prefs) : []), [session, view, prefs])
  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? entries.filter((e) => (e.title || 'general chat').toLowerCase().includes(q)) : entries
  }, [entries, query])
  const matches = found.slice(0, LIMIT)
  const more = found.length - matches.length

  const pick = (key: string) => {
    setOpen(false)
    setQuery('')
    revealColumn(accountId, key)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger
        className={cn('flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 -ml-1.5 text-left hover:bg-foreground/5', props.className)}
        title="Switch conversation"
      >
        <span className={cn('truncate text-[0.8125rem] font-medium', props.title === '' && 'italic')}>{props.title || 'general chat'}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0">
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder="Find a conversation…" />
          <CommandList>
            <CommandEmpty>No conversations match.</CommandEmpty>
            {matches.map((e) => (
              <EntryItem key={e.key} accountId={accountId} entry={e} current={e.key === props.current} viewStreamId={viewStreamId(view)} onPick={pick} />
            ))}
            {more > 0 && <div className="px-2 py-1.5 text-[0.6875rem] text-muted-foreground">{more} more. Type to narrow the list.</div>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function EntryItem(props: { accountId: string; entry: StripEntry; current: boolean; viewStreamId: number | null; onPick: (key: string) => void }) {
  const { entry } = props
  const streamId = entry.narrow.kind === 'stream' ? entry.narrow.streamId : null
  const sub = useApp((s) => (streamId === null ? undefined : s.sessions[props.accountId]?.subscriptions[streamId]))
  const Icon = entry.narrow.kind === 'stream' ? LineSquiggle : entry.narrow.kind === 'dm' ? MessagesSquare : Rss
  return (
    <CommandItem value={entry.key} onSelect={() => props.onPick(entry.key)} className="text-[0.8125rem]">
      <Icon style={{ color: sub?.color }} />
      <span className={cn('truncate', entry.title === '' && 'italic', entry.unread > 0 && 'font-medium')}>{entry.title || 'general chat'}</span>
      {/* Views across channels name the channel. */}
      {streamId !== null && props.viewStreamId === null && sub && (
        <span className="shrink-0 truncate text-[0.6875rem] text-muted-foreground">#{sub.name}</span>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        {entry.unread > 0 && <span className="text-[0.6875rem] text-muted-foreground tabular-nums">{entry.unread}</span>}
        <Check className={cn('size-3.5', !props.current && 'invisible')} />
      </span>
    </CommandItem>
  )
}
