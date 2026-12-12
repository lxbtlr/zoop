import { Check, ChevronDown, Hash, Lock, LogOut, Plus, Search } from 'lucide-react'
import { useMemo } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { modKey } from '@/lib/platform'
import { selectStream, signOut, switchAccount } from '@/state/actions'
import { setApp, streamUnread, useApp, useSession, type Account, type Session } from '@/state/store'
import { sortSubscriptions } from '@/state/subscriptions'
import type { Subscription } from '@/zulip/types'
import { RealmIcon, UserAvatar } from './Identity'

function unreadTotal(session: Session | undefined): number {
  if (!session) return 0
  let total = 0
  for (const streamId of Object.keys(session.unread)) {
    if (!session.subscriptions[Number(streamId)]?.is_muted) total += streamUnread(session, Number(streamId))
  }
  return total
}

export function LeftSidebar({ account }: { account: Account }) {
  const session = useSession(account.id)

  return (
    <aside className="flex w-[244px] shrink-0 flex-col pb-2 pl-2">
      <div className="flex items-center gap-1 px-1 pb-3">
        <OrgSwitcher account={account} />
        <button
          className="ml-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          aria-label="Open channel"
          onClick={() => setApp((s) => void (s.channelPickerOpen = true))}
        >
          <Search className="size-4" />
        </button>
      </div>

      <ChannelList account={account} session={session} />

      <SidebarFooter account={account} session={session} />
    </aside>
  )
}

function OrgSwitcher({ account }: { account: Account }) {
  const accounts = useApp((s) => s.accounts)
  const sessions = useApp((s) => s.sessions)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-[13px] font-medium outline-none hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent">
        <RealmIcon src={account.realmIcon} name={account.realmName} />
        <span className="truncate">{account.realmName}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Organizations</DropdownMenuLabel>
        {accounts.map((a, i) => {
          const unread = unreadTotal(sessions[a.id])
          return (
            <DropdownMenuItem key={a.id} onSelect={() => switchAccount(a.id)} className="gap-2">
              <RealmIcon src={a.realmIcon} name={a.realmName} />
              <div className="min-w-0 flex-1">
                <div className="truncate">{a.realmName}</div>
                <div className="truncate text-xs text-muted-foreground">{a.email}</div>
              </div>
              {a.id === account.id ? (
                <Check className="size-4" />
              ) : unread > 0 ? (
                <span className="size-1.5 rounded-full bg-sky-400" />
              ) : null}
              {i < 9 && (
                <DropdownMenuShortcut>
                  {modKey}
                  {i + 1}
                </DropdownMenuShortcut>
              )}
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setApp((s) => void (s.addingAccount = true))}>
          <Plus />
          Add organization
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => void signOut(account.id)}>
          <LogOut />
          Sign out of {account.realmName}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ChannelList({ account, session }: { account: Account; session: Session | undefined }) {
  const activeStream = useApp((s) => s.activeStream[account.id])
  const subscriptions = session?.subscriptions
  const subs = useMemo(() => (subscriptions ? sortSubscriptions(subscriptions) : []), [subscriptions])

  const pinned = subs.filter((s) => s.pin_to_top)
  const rest = subs.filter((s) => !s.pin_to_top)


  if (!session || (session.status !== 'live' && subs.length === 0)) {
    return (
      <div className="flex-1 space-y-2 px-3 pt-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-4 animate-pulse rounded bg-sidebar-accent" style={{ width: `${50 + ((i * 37) % 40)}%` }} />
        ))}
      </div>
    )
  }

  return (
    <nav className="-mr-1 flex-1 space-y-4 overflow-y-auto pr-1">
      {pinned.length > 0 && (
        <Section title="Pinned">
          {pinned.map((sub) => (
            <ChannelRow
              key={sub.stream_id}
              sub={sub}
              unread={streamUnread(session, sub.stream_id)}
              active={activeStream === sub.stream_id}
              onClick={() => selectStream(account.id, sub.stream_id)}
            />
          ))}
        </Section>
      )}
      <Section title="Channels">
        {rest.map((sub) => (
          <ChannelRow
            key={sub.stream_id}
            sub={sub}
            unread={streamUnread(session, sub.stream_id)}
            active={activeStream === sub.stream_id}
            onClick={() => selectStream(account.id, sub.stream_id)}
          />
        ))}
      </Section>
    </nav>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{title}</div>
      <div className="space-y-px">{children}</div>
    </div>
  )
}

function ChannelRow(props: {
  sub: Subscription
  unread: number
  active: boolean
  onClick: () => void
}) {
  const { sub, unread } = props
  const Icon = sub.invite_only ? Lock : Hash
  const showUnread = unread > 0 && !sub.is_muted
  return (
    <button
      onClick={props.onClick}
      className={cn(
        'group flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
        props.active && 'bg-sidebar-accent text-sidebar-foreground',
        showUnread && 'font-medium text-sidebar-foreground',
        sub.is_muted && 'opacity-50',
      )}
    >
      <Icon className="size-3.5 shrink-0" style={{ color: sub.color }} strokeWidth={2.25} />
      <span className="truncate">{sub.name}</span>
      {showUnread && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{unread}</span>}
    </button>
  )
}

function SidebarFooter({ account, session }: { account: Account; session: Session | undefined }) {
  const me = session?.users[account.userId]
  const status = session?.status ?? 'connecting'
  const label =
    status === 'live'
      ? 'Connected'
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'reconnecting'
          ? 'Reconnecting…'
          : status === 'signed-out'
            ? 'Signed out'
            : 'Disconnected'

  return (
    <div className="mt-2 flex items-center gap-2 px-1.5 pt-2">
      <UserAvatar
        src={me?.avatar_url ? new URL(me.avatar_url, account.realmUrl).toString() : null}
        name={me?.full_name ?? account.email}
        className="size-6 rounded-full"
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px]">{me?.full_name ?? account.email}</div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground" title={session?.error}>
          <span
            className={cn(
              'size-1.5 rounded-full',
              status === 'live' ? 'bg-emerald-500' : status === 'error' || status === 'signed-out' ? 'bg-red-500' : 'bg-amber-500',
            )}
          />
          {label}
        </div>
      </div>
    </div>
  )
}
