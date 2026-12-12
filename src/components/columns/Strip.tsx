import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from '@dnd-kit/core'
import { SortableContext, arrayMove, horizontalListSortingStrategy } from '@dnd-kit/sortable'
import { Hash, Lock, MessagesSquare, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { useStrip } from '@/hooks/useStrip'
import { setDisplayedOrder } from '@/lib/column-focus'
import { modKey } from '@/lib/platform'
import { ensureTopics, setDraftOpen, setPinnedOrder, unpinColumn } from '@/state/actions'
import type { StripEntry } from '@/state/strip'
import { setApp, useApp, viewStreamId, type Account, type ViewKey } from '@/state/store'
import { DRAFT_KEY, DraftColumn } from './DraftColumn'
import { StripColumn } from './StripColumn'

/** The main panel: a header for the selected view and its columns. */
export function Strip({ account }: { account: Account }) {
  const view = useApp((s) => s.activeView[account.id] ?? null)
  const streamId = viewStreamId(view)
  const sub = useApp((s) => (streamId == null ? undefined : s.sessions[account.id]?.subscriptions[streamId]))

  if (!view || (streamId !== null && !sub)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-muted-foreground">
        <p>Select a channel to see its topics.</p>
        <Button variant="outline" size="sm" onClick={() => setApp((s) => void (s.channelPickerOpen = true))}>
          Find a channel
          <Kbd>{modKey}K</Kbd>
        </Button>
      </div>
    )
  }

  const Icon = streamId === null ? MessagesSquare : sub?.invite_only ? Lock : Hash
  const name = streamId === null ? 'Direct messages' : sub!.name
  return (
    <div className="relative flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-3.5">
        <Icon className="size-4 shrink-0" style={{ color: sub?.color }} strokeWidth={2.25} />
        <span className="truncate font-medium">{name}</span>
        <ColumnCount accountId={account.id} view={view} />
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setDraftOpen(account.id, true)}>
          <Plus />
          {streamId === null ? 'New message' : 'New topic'}
        </Button>
      </header>

      <Columns key={view} account={account} view={view} streamName={sub?.name} color={sub?.color} />
    </div>
  )
}

function ColumnCount({ accountId, view }: { accountId: string; view: ViewKey }) {
  const streamId = viewStreamId(view)
  const count = useApp((s) =>
    streamId === null
      ? Object.keys(s.sessions[accountId]?.dms ?? {}).length
      : s.sessions[accountId]?.topics[streamId]?.list.length,
  )
  if (!count) return null
  const noun = streamId === null ? 'conversation' : 'topic'
  return (
    <span className="text-muted-foreground">
      {count} {count === 1 ? noun : `${noun}s`}
    </span>
  )
}

/** Keeps a dragged column on the horizontal axis. */
const horizontalOnly: Modifier = ({ transform }) => ({ ...transform, y: 0 })

function Columns(props: { account: Account; view: ViewKey; streamName?: string; color?: string }) {
  const { account, view } = props
  const streamId = viewStreamId(view)
  const status = useApp((s) => s.sessions[account.id]?.status)
  const topics = useApp((s) => (streamId === null ? undefined : s.sessions[account.id]?.topics[streamId]))
  const focusedKey = useApp((s) => s.focusedColumn[account.id])
  const draftOpen = useApp((s) => s.draftOpen[account.id] ?? false)

  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null)
  const [pointerInside, setPointerInside] = useState(false)
  const [focusInside, setFocusInside] = useState(false)
  const entries = useStrip(account.id, view, pointerInside || focusInside)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  useEffect(() => {
    if (streamId !== null && status === 'live' && (!topics || topics.stale)) void ensureTopics(account.id, streamId)
  }, [status, topics, account.id, streamId])

  // Keyboard navigation skips collapsed columns.
  useEffect(() => {
    setDisplayedOrder([...(draftOpen ? [DRAFT_KEY] : []), ...entries.filter((e) => !e.collapsed).map((e) => e.key)])
  }, [entries, draftOpen])

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    applyDrop(account.id, entries, String(active.id), String(over.id))
  }

  if (streamId !== null && (!topics || (topics.loading && topics.list.length === 0))) {
    return <StripSkeleton />
  }

  const pinnedCount = entries.filter((e) => e.pinned).length

  return (
    <div
      ref={setScrollRoot}
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onFocus={() => setFocusInside(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusInside(false)
      }}
      className="flex min-h-0 flex-1 overflow-x-auto overflow-y-hidden"
    >
      {draftOpen && <DraftColumn account={account} view={view} streamName={props.streamName} />}
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[horizontalOnly]} onDragEnd={onDragEnd}>
        <SortableContext items={entries.map((e) => e.key)} strategy={horizontalListSortingStrategy}>
          {entries.map((entry, i) => (
            <div key={entry.key} className="contents">
              {/* The boundary between pinned and recent columns. */}
              {i === pinnedCount && pinnedCount > 0 && <div className="w-1 shrink-0 bg-white/[0.06]" />}
              <StripColumn
                account={account}
                entry={entry}
                color={props.color}
                focused={entry.key === focusedKey}
                scrollRoot={scrollRoot}
              />
            </div>
          ))}
        </SortableContext>
      </DndContext>
      {entries.length === 0 && !draftOpen && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
          <p>{streamId === null ? 'No conversations yet.' : 'No topics in this channel yet.'}</p>
          <Button variant="outline" size="sm" onClick={() => setDraftOpen(account.id, true)}>
            <Plus />
            {streamId === null ? 'New message' : 'Start a topic'}
          </Button>
        </div>
      )}
    </div>
  )
}

/**
 * Applies a column drop. Pinned columns form a prefix of the strip. A column
 * dropped inside that prefix, or right after it, gets pinned at that place.
 * A pinned column dropped further right gets unpinned and returns to its
 * recency place.
 */
function applyDrop(accountId: string, entries: StripEntry[], activeKey: string, overKey: string) {
  const keys = entries.map((e) => e.key)
  const next = arrayMove(keys, keys.indexOf(activeKey), keys.indexOf(overKey))
  const pinned = new Set(entries.filter((e) => e.pinned && e.key !== activeKey).map((e) => e.key))
  const index = next.indexOf(activeKey)

  if (index <= pinned.size) {
    setPinnedOrder(
      accountId,
      next.filter((k) => k === activeKey || pinned.has(k)),
    )
  } else if (entries.find((e) => e.key === activeKey)?.pinned) {
    unpinColumn(accountId, activeKey)
  }
}

function StripSkeleton() {
  return (
    <div className="flex flex-1 gap-px overflow-hidden">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="w-[380px] shrink-0 space-y-3 border-r p-4">
          <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
          <div className="h-3 w-5/6 animate-pulse rounded bg-muted/60" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted/60" />
        </div>
      ))}
    </div>
  )
}
