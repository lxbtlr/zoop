import { Hash, LayoutList, Lock, MessagesSquare, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { actionsFor, labelFor, runAction } from '@/actions/registry'
import { targetOf } from '@/actions/resolve'
import type { Target } from '@/actions/types'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import { FIXED_VIEWS, viewMeta } from '@/lib/view-meta'
import { openPanel } from '@/components/panels/panel-store'
import { selectView } from '@/state/actions'
import { dmUnread, setApp, streamUnread, streamView, useApp, useSession, type Account, type ViewKey } from '@/state/store'

/**
 * ⌘K: a message search for the typed text, the actions of the focused
 * column, then navigation to views and channels.
 */
export function CommandPalette({ account }: { account: Account }) {
  const open = useApp((s) => s.paletteOpen)
  const session = useSession(account.id)
  const subscriptions = session?.subscriptions
  const subs = useMemo(
    () => Object.values(subscriptions ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [subscriptions],
  )

  const [query, setQuery] = useState('')
  const setOpen = (value: boolean) => {
    setApp((s) => void (s.paletteOpen = value))
    if (!value) setQuery('')
  }

  // The focused column, resolved through its header like a right-click would.
  const focused: Target | null = useMemo(() => {
    if (!open) return null
    const key = useApp.getState().focusedColumn[account.id]
    const header = key ? document.querySelector<HTMLElement>(`[data-ctx="column"][data-column-key="${CSS.escape(key)}"]`) : null
    return header ? targetOf(header) : null
  }, [open, account.id])

  function go(view: ViewKey) {
    setOpen(false)
    selectView(account.id, view)
  }

  const columnTitle = focused?.kind === 'column' ? focused.entry.title || 'general chat' : ''

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Command palette" description="Run an action or go to a channel">
      <Command>
        <CommandInput value={query} onValueChange={setQuery} placeholder="Search messages, run a command, or go to a channel…" />
        <CommandList>
          <CommandEmpty>Nothing found.</CommandEmpty>
          {query.trim() && (
            <CommandGroup heading="Search">
              {/* Always shown: the query itself is the search, whatever the fuzzy match says. */}
              <CommandItem forceMount value={`search ${query}`} onSelect={() => go(`search:${query.trim()}`)}>
                <Search />
                Search messages for “{query.trim()}”
                <CommandShortcut>↵</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          )}
          {focused && (
            <CommandGroup heading={columnTitle}>
              {actionsFor(focused).map((a) => {
                const Icon = a.icon
                const label = labelFor(a, focused)
                return (
                  <CommandItem
                    key={a.id}
                    value={`${label} ${a.id}`}
                    onSelect={() => {
                      setOpen(false)
                      void runAction(a, focused as never)
                    }}
                  >
                    {Icon && <Icon />}
                    {label}
                    {a.shortcut && <CommandShortcut>{a.shortcut}</CommandShortcut>}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          )}
          <CommandGroup heading="Go to">
            {FIXED_VIEWS.map((view) => {
              const meta = viewMeta(view, session)
              return (
                <CommandItem key={view} value={`${meta.title} ${view}`} onSelect={() => go(view)}>
                  <meta.icon />
                  {meta.title}
                </CommandItem>
              )
            })}
            <CommandItem
              value="Browse channels subscribe join"
              onSelect={() => {
                setOpen(false)
                openPanel({ kind: 'channels', accountId: account.id, filter: 'not-subscribed' })
              }}
            >
              <LayoutList />
              Browse channels
            </CommandItem>
            <CommandItem value="Direct messages dm" onSelect={() => go('dm')}>
              <MessagesSquare />
              Direct messages
              {dmUnread(session) > 0 && (
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">{dmUnread(session)}</span>
              )}
            </CommandItem>
            {subs.map((sub) => {
              const Icon = sub.invite_only ? Lock : Hash
              const unread = streamUnread(session, sub.stream_id)
              return (
                <CommandItem
                  key={sub.stream_id}
                  value={`${sub.name} ${sub.stream_id}`}
                  onSelect={() => go(streamView(sub.stream_id))}
                >
                  <Icon style={{ color: sub.color }} />
                  <span className="truncate">{sub.name}</span>
                  {unread > 0 && !sub.is_muted && (
                    <span className="ml-auto text-xs text-muted-foreground tabular-nums">{unread}</span>
                  )}
                </CommandItem>
              )
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
