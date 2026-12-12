import { ChevronDown, ChevronsLeft, EyeOff, Pin } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { focusColumnComposer } from '@/lib/column-focus'
import { sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { viewMeta } from '@/lib/view-meta'
import { cn } from '@/lib/utils'
import { ensureSubscribers, openDm, revealColumn } from '@/state/actions'
import { peopleGroups, type PeopleGroup } from '@/state/people'
import { computeStrip, viewEntries } from '@/state/strip'
import {
  emptyPrefs,
  presenceOf,
  setApp,
  useApp,
  viewStreamId,
  type Account,
  type Session,
  type ViewKey,
} from '@/state/store'
import { UserAvatar } from './Identity'
import { PresenceDot, StatusEmoji } from './Presence'

const NO_PREFS = emptyPrefs()

/** People of the conversation, channel and organization, or the view's topics. */
export function RightSidebar({ account }: { account: Account }) {
  const view = useApp((s) => s.activeView[account.id] ?? null)
  const session = useApp((s) => s.sessions[account.id])
  const tab = useApp((s) => s.rightSidebarTab)
  const setTab = (t: 'people' | 'topics') => setApp((s) => void (s.rightSidebarTab = t))

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-3 pr-2 pb-2 pl-1">
      <div role="tablist" aria-label="Sidebar" className="flex gap-0.5 rounded-md bg-muted p-0.5">
        {(['people', 'topics'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              'h-6 flex-1 rounded text-[12px] text-muted-foreground transition-colors hover:text-foreground',
              tab === t && 'bg-background text-foreground shadow-sm',
            )}
          >
            {t === 'people' ? 'People' : viewStreamId(view) === null ? 'Conversations' : 'Topics'}
          </button>
        ))}
      </div>
      {!session || !view ? (
        <div className="flex flex-1 items-center justify-center text-muted-foreground">Nothing selected</div>
      ) : tab === 'people' ? (
        <PeoplePanel account={account} session={session} view={view} />
      ) : (
        <TopicsPanel account={account} session={session} view={view} />
      )}
    </aside>
  )
}

// --- People ----------------------------------------------------------------------

/** "Others" beyond this many people waits behind "Show more", online people first. */
const OTHERS_LIMIT = 60

function PeoplePanel(props: { account: Account; session: Session; view: ViewKey }) {
  const { account, session, view } = props
  const prefs = useApp((s) => s.columnPrefs[account.id]?.[view] ?? NO_PREFS)
  const focusedKey = useApp((s) => s.focusedColumn[account.id] ?? null)
  const [filter, setFilter] = useState('')
  const streamId = viewStreamId(view)

  useEffect(() => {
    if (streamId !== null) void ensureSubscribers(account.id, streamId)
  }, [account.id, streamId, session.status])

  const groups = useMemo(() => {
    const all = peopleGroups(session, view, prefs, focusedKey)
    const q = filter.trim().toLowerCase()
    if (!q) return all
    return all
      .map((g) => ({ ...g, userIds: g.userIds.filter((id) => session.users[id]?.full_name.toLowerCase().includes(q)) }))
      .filter((g) => g.userIds.length)
  }, [session, view, prefs, focusedKey, filter])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter people"
        spellCheck={false}
        className="h-7 rounded-md border bg-input/30 px-2 text-[12px] outline-none placeholder:text-muted-foreground focus:border-white/20"
      />
      <div className="-mr-1 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {groups.map((g) => (
          <PeopleSection key={g.id} account={account} session={session} group={g} filtered={!!filter.trim()} />
        ))}
      </div>
    </div>
  )
}

function PeopleSection(props: { account: Account; session: Session; group: PeopleGroup; filtered: boolean }) {
  const { account, session, group } = props
  const [collapsed, setCollapsed] = useState(false)
  const [showAll, setShowAll] = useState(false)

  // The group is sorted by presence, so a prefix keeps everyone online first.
  const limited = group.id === 'others' && !showAll && !props.filtered && group.userIds.length > OTHERS_LIMIT
  const online = limited ? group.userIds.filter((id) => presenceOf(session, id) !== 'offline').length : 0
  const visible = limited ? group.userIds.slice(0, Math.max(online, OTHERS_LIMIT)) : group.userIds
  const hiddenCount = group.userIds.length - visible.length

  return (
    <section>
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="flex h-6 w-full items-center gap-1 rounded-md pr-2 pl-0.5 text-left text-[11px] font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground"
      >
        <ChevronDown className={cn('size-3 transition-transform', collapsed && '-rotate-90')} />
        <span className="flex-1 truncate">{group.title}</span>
        <span className="tabular-nums normal-case">{group.userIds.length}</span>
      </button>
      {!collapsed && (
        <div className="mt-0.5 space-y-px">
          {visible.map((id) => (
            <PersonRow key={id} account={account} session={session} userId={id} />
          ))}
          {hiddenCount > 0 && (
            <button
              onClick={() => setShowAll(true)}
              className="h-7 w-full rounded-md px-2 text-left text-[12px] text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
            >
              Show {hiddenCount} more
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function PersonRow(props: { account: Account; session: Session; userId: number }) {
  const { account, session, userId } = props
  const user = session.users[userId]
  if (!user) return null
  const self = userId === session.userId
  const avatar = user.avatar_url ? new URL(user.avatar_url, account.realmUrl).toString() : null

  return (
    <button
      data-ctx="user"
      data-user-id={userId}
      onClick={() => {
        if (self) return
        const key = openDm(account.id, [userId])
        requestAnimationFrame(() => focusColumnComposer(key))
      }}
      title={self ? undefined : `Message ${user.full_name}`}
      className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
    >
      <span className="relative shrink-0">
        <UserAvatar src={avatar} name={user.full_name} className="size-5 rounded-[5px] text-[8px]" />
        <PresenceDot
          accountId={account.id}
          userId={userId}
          className="absolute -right-0.5 -bottom-0.5 size-[7px] ring-2 ring-shell"
        />
      </span>
      <span className="truncate">
        {user.full_name}
        {self && <span className="text-muted-foreground/70"> (you)</span>}
      </span>
      <StatusEmoji accountId={account.id} userId={userId} />
    </button>
  )
}

// --- Topics ----------------------------------------------------------------------

/** The view's description, and every column it can show. */
function TopicsPanel(props: { account: Account; session: Session; view: ViewKey }) {
  const { account, session, view } = props
  const prefs = useApp((s) => s.columnPrefs[account.id]?.[view] ?? NO_PREFS)
  const focusedKey = useApp((s) => s.focusedColumn[account.id])
  const streamId = viewStreamId(view)
  const sub = streamId === null ? undefined : session.subscriptions[streamId]

  const rows = useMemo(() => {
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

  const meta = viewMeta(view, session)
  const open = (key: string) => {
    revealColumn(account.id, key)
    requestAnimationFrame(() => focusColumnComposer(key))
  }

  return (
    <div className="-mr-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
      <div className="space-y-2 px-2">
        <div className="flex items-center gap-2 font-medium">
          <meta.icon className="size-4" style={{ color: meta.color }} strokeWidth={2.25} />
          <span className="truncate">{meta.title}</span>
        </div>
        {description && (
          <div
            className="zulip-content text-muted-foreground"
            onClick={openExternalLink}
            dangerouslySetInnerHTML={{ __html: description }}
          />
        )}
      </div>

      <div className="space-y-px">
        {rows.map((r) => (
          <button
            key={r.key}
            onClick={() => open(r.key)}
            className={cn(
              'flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground',
              r.key === focusedKey && 'bg-foreground/10 font-medium text-foreground',
              r.state !== 'shown' && 'text-muted-foreground/60',
              r.unread > 0 && 'font-medium text-foreground',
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
  )
}
