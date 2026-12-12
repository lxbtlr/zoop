import { ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { focusColumnComposer } from '@/lib/column-focus'
import { cn } from '@/lib/utils'
import { ensureSubscribers, openDm } from '@/state/actions'
import { peopleGroups, type PeopleGroup } from '@/state/people'
import {
  emptyPrefs,
  useApp,
  viewStreamId,
  type Account,
  type Session,
  type ViewKey,
} from '@/state/store'
import { UserAvatar } from './Identity'
import { PresenceDot, StatusEmoji } from './Presence'

const NO_PREFS = emptyPrefs()

/** The people of the conversation, the channel and the organization. */
export function RightSidebar({ account }: { account: Account }) {
  const view = useApp((s) => s.activeView[account.id] ?? null)
  const session = useApp((s) => s.sessions[account.id])

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-3 pr-2 pb-2 pl-1">
      {!session || !view ? (
        <div className="flex flex-1 items-center justify-center text-muted-foreground">Nothing selected</div>
      ) : (
        <PeoplePanel account={account} session={session} view={view} />
      )}
    </aside>
  )
}

// --- People ----------------------------------------------------------------------

/** Height of each row of the people list, headings included. */
const ROW_HEIGHT = 28

type Row = { kind: 'heading'; group: PeopleGroup; collapsed: boolean } | { kind: 'person'; userId: number }

function PeoplePanel(props: { account: Account; session: Session; view: ViewKey }) {
  const { account, session, view } = props
  const prefs = useApp((s) => s.columnPrefs[account.id]?.[view] ?? NO_PREFS)
  const focusedKey = useApp((s) => s.focusedColumn[account.id] ?? null)
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const streamId = viewStreamId(view)
  const scroller = useRef<HTMLDivElement>(null)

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

  const rows = useMemo(() => {
    const out: Row[] = []
    for (const group of groups) {
      const isCollapsed = collapsed.has(group.id)
      out.push({ kind: 'heading', group, collapsed: isCollapsed })
      if (!isCollapsed) for (const userId of group.userIds) out.push({ kind: 'person', userId })
    }
    return out
  }, [groups, collapsed])

  const { start, end } = useVisibleRows(scroller, rows.length, ROW_HEIGHT)

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter people"
        spellCheck={false}
        className="h-7 rounded-md border bg-input/30 px-2 text-[12px] outline-none placeholder:text-muted-foreground focus:border-white/20"
      />
      <div ref={scroller} className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="relative" style={{ height: rows.length * ROW_HEIGHT }}>
          <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
            {rows.slice(start, end).map((row) =>
              row.kind === 'heading' ? (
                <button
                  key={`h-${row.group.id}`}
                  onClick={() => toggle(row.group.id)}
                  style={{ height: ROW_HEIGHT }}
                  className="flex w-full items-end gap-1 rounded-md pr-2 pb-1 pl-0.5 text-left text-[11px] font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground"
                >
                  <ChevronDown className={cn('size-3 transition-transform', row.collapsed && '-rotate-90')} />
                  <span className="flex-1 truncate">{row.group.title}</span>
                  <span className="tabular-nums normal-case">{row.group.userIds.length}</span>
                </button>
              ) : (
                <PersonRow key={row.userId} account={account} session={session} userId={row.userId} />
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * The rows of a fixed-height list that the scroll container shows, with
 * `overscan` rows on each side. Only these rows render.
 */
function useVisibleRows(ref: React.RefObject<HTMLElement | null>, count: number, rowHeight: number, overscan = 8) {
  const [view, setView] = useState({ top: 0, height: 800 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setView((v) => (v.top === el.scrollTop && v.height === el.clientHeight ? v : { top: el.scrollTop, height: el.clientHeight }))
    // The observer also fires once at the start, with the first size.
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [ref])

  const start = Math.max(0, Math.floor(view.top / rowHeight) - overscan)
  const end = Math.min(count, Math.ceil((view.top + view.height) / rowHeight) + overscan)
  return { start, end }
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
