import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Eye, EyeOff, Pin, PinOff, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Kbd } from '@/components/ui/kbd'
import { focusColumnComposer } from '@/lib/column-focus'
import { formatDay, formatTime, sameDay } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  ensureNarrow,
  hideTopic,
  pinTopic,
  reorderPinned,
  revealTopic,
  setOverviewOpen,
  unhideTopic,
  unpinTopic,
} from '@/state/actions'
import { topicKey } from '@/state/narrow'
import { allTopics } from '@/state/strip'
import { emptyPrefs, useApp, type Account } from '@/state/store'
import type { Message } from '@/zulip/types'

type Card = { key: string; name: string; pinned: boolean; unread: number; hidden?: boolean }

const PINNED_ZONE = 'zone:pinned'
const FREE_ZONE = 'zone:free'
const FREE_PREFIX = 'free:'
const NO_PREFS = emptyPrefs()

/**
 * Exposé-style view of every topic in a channel. Drag cards into or within
 * "Pinned" to arrange the strip; drag a pinned card out to unpin it.
 */
export function Overview(props: { account: Account; streamId: number; streamName: string }) {
  const { account, streamId } = props
  const session = useApp((s) => s.sessions[account.id])
  const prefs = useApp((s) => s.topicPrefs[account.id]?.[streamId] ?? NO_PREFS)
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState(0)
  const [dragging, setDragging] = useState<Card | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  // The newest messages of the channel give the cards their previews.
  useEffect(() => {
    void ensureNarrow(account.id, { streamId })
  }, [account.id, streamId])

  const groups = useMemo(() => allTopics(session, streamId, prefs), [session, streamId, prefs])
  const latest = useMemo(() => latestByTopic(session?.messages, streamId), [session?.messages, streamId])

  const match = (c: Card) => !filter || c.name.toLowerCase().includes(filter.toLowerCase())
  const pinned = groups.pinned.filter(match)
  const recent = groups.recent.filter(match)
  const other = groups.other.filter(match)
  const hidden = groups.hidden.filter(match).map((c) => ({ ...c, hidden: true }))
  const flat: Card[] = [...pinned, ...recent, ...other, ...hidden]
  const selectedKey = flat[Math.min(selected, flat.length - 1)]?.key

  function jump(key: string) {
    revealTopic(account.id, key)
    setOverviewOpen(false)
    requestAnimationFrame(() => focusColumnComposer(key))
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const columns = gridColumns(gridRef.current)
    const move = (delta: number) => {
      e.preventDefault()
      setSelected((i) => Math.max(0, Math.min(flat.length - 1, i + delta)))
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setOverviewOpen(false)
    } else if (e.key === 'ArrowRight') move(1)
    else if (e.key === 'ArrowLeft') move(-1)
    else if (e.key === 'ArrowDown') move(columns)
    else if (e.key === 'ArrowUp') move(-columns)
    else if (e.key === 'Enter' && selectedKey) {
      e.preventDefault()
      jump(selectedKey)
    }
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  function onDragStart(e: DragStartEvent) {
    const key = String(e.active.id).replace(FREE_PREFIX, '')
    setDragging(flat.find((c) => c.key === key) ?? null)
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null)
    if (!over) return
    const activeId = String(active.id)
    const overId = String(over.id)
    const pinnedKeys = prefs.pinned
    const overPinnedIndex = pinnedKeys.indexOf(overId)

    if (activeId.startsWith(FREE_PREFIX)) {
      const key = activeId.slice(FREE_PREFIX.length)
      if (overPinnedIndex >= 0) pinTopic(account.id, key, overPinnedIndex)
      else if (overId === PINNED_ZONE) pinTopic(account.id, key)
      return
    }
    if (overId === FREE_ZONE || overId.startsWith(FREE_PREFIX)) {
      unpinTopic(account.id, activeId)
    } else if (overPinnedIndex >= 0 && activeId !== overId) {
      reorderPinned(account.id, arrayMove(pinnedKeys, pinnedKeys.indexOf(activeId), overPinnedIndex))
    }
  }

  const cardProps = (c: Card) => ({
    card: c,
    preview: latest.get(c.key),
    selected: c.key === selectedKey,
    onOpen: () => jump(c.key),
    onTogglePin: () => (c.pinned ? unpinTopic(account.id, c.key) : pinTopic(account.id, c.key)),
    onToggleHide: () => (c.hidden ? unhideTopic(account.id, c.key) : hideTopic(account.id, c.key)),
  })

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col bg-background/97 backdrop-blur-sm animate-in fade-in-0 zoom-in-[0.98] duration-150"
      onKeyDown={onKeyDown}
    >
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-3.5">
        <Search className="size-4 text-muted-foreground" />
        <input
          autoFocus
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setSelected(0)
          }}
          placeholder={`Filter topics in #${props.streamName}`}
          spellCheck={false}
          className="flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
        <span className="hidden items-center gap-1 text-xs text-muted-foreground md:flex">
          <Kbd>↑↓←→</Kbd> select <Kbd>↵</Kbd> open <Kbd>esc</Kbd> close
        </span>
        <button
          aria-label="Close overview"
          onClick={() => setOverviewOpen(false)}
          className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </header>

      <div ref={gridRef} className="flex-1 space-y-6 overflow-y-auto p-4">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <PinnedZone empty={pinned.length === 0}>
            <SortableContext items={pinned.map((c) => c.key)} strategy={rectSortingStrategy}>
              {pinned.map((c) => (
                <SortableCard key={c.key} {...cardProps(c)} />
              ))}
            </SortableContext>
          </PinnedZone>

          <FreeZone>
            <Section title="In the strip" hint="Recent topics, newest first" cards={recent}>
              {recent.map((c) => (
                <DraggableCard key={c.key} {...cardProps(c)} />
              ))}
            </Section>
            <Section title="Other topics" cards={other}>
              {other.map((c) => (
                <DraggableCard key={c.key} {...cardProps(c)} />
              ))}
            </Section>
            <Section title="Hidden" cards={hidden}>
              {hidden.map((c) => (
                <TopicCard key={c.key} {...cardProps(c)} />
              ))}
            </Section>
          </FreeZone>

          <DragOverlay dropAnimation={null}>
            {dragging && <TopicCard {...cardProps(dragging)} selected={false} lifted />}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  )
}

function PinnedZone({ empty, children }: { empty: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: PINNED_ZONE })
  return (
    <section>
      <SectionTitle title="Pinned" hint="Drag to arrange. Pinned topics come first in the strip." />
      <div
        ref={setNodeRef}
        className={cn(
          'grid min-h-[104px] grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5 rounded-xl transition-colors',
          empty && 'border border-dashed',
          isOver && 'bg-white/[0.03]',
        )}
      >
        {empty && (
          <div className="col-span-full flex items-center justify-center text-muted-foreground">
            Drag a topic here to pin it
          </div>
        )}
        {children}
      </div>
    </section>
  )
}

function FreeZone({ children }: { children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id: FREE_ZONE })
  return (
    <div ref={setNodeRef} className="space-y-6">
      {children}
    </div>
  )
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline gap-2 px-0.5">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {hint && <span className="text-[11px] text-muted-foreground/60">{hint}</span>}
    </div>
  )
}

function Section(props: { title: string; hint?: string; cards: Card[]; children: React.ReactNode }) {
  if (props.cards.length === 0) return null
  return (
    <section>
      <SectionTitle title={props.title} hint={props.hint} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">{props.children}</div>
    </section>
  )
}

type CardProps = {
  card: Card
  preview: Message | undefined
  selected: boolean
  lifted?: boolean
  onOpen: () => void
  onTogglePin: () => void
  onToggleHide: () => void
}

function SortableCard(props: CardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.card.key })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && 'opacity-30')}
      {...attributes}
      {...listeners}
    >
      <TopicCard {...props} />
    </div>
  )
}

function DraggableCard(props: CardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: FREE_PREFIX + props.card.key })
  return (
    <div ref={setNodeRef} className={cn(isDragging && 'opacity-30')} {...attributes} {...listeners}>
      <TopicCard {...props} />
    </div>
  )
}

function TopicCard(props: CardProps) {
  const { card, preview } = props
  const selectedRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (props.selected) selectedRef.current?.scrollIntoView({ block: 'nearest' })
  }, [props.selected])

  return (
    <div
      ref={selectedRef}
      onClick={props.onOpen}
      className={cn(
        'group/card relative flex h-[104px] cursor-pointer flex-col gap-1.5 rounded-lg border bg-card/50 p-3 transition-colors hover:border-white/20 hover:bg-card',
        props.selected && 'border-white/25 bg-card ring-2 ring-ring/60',
        props.lifted && 'rotate-1 cursor-grabbing border-white/25 bg-card shadow-2xl',
        card.hidden && 'opacity-60',
      )}
    >
      <div className="flex items-center gap-1.5 pr-12">
        {card.pinned && <Pin className="size-3 shrink-0 -rotate-45 text-muted-foreground" />}
        <span className={cn('truncate font-medium', card.name === '' && 'italic')}>{card.name || 'general chat'}</span>
        {card.unread > 0 && (
          <span className="rounded-full bg-sky-500/15 px-1.5 text-[11px] font-medium text-sky-300 tabular-nums">
            {card.unread}
          </span>
        )}
      </div>
      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
        {preview ? (
          <>
            <span className="text-foreground/75">{preview.sender_full_name}: </span>
            {plainText(preview.content)}
          </>
        ) : (
          <span className="italic opacity-60">No recent messages loaded</span>
        )}
      </p>
      {preview && <span className="mt-auto text-[11px] text-muted-foreground/70">{when(preview.timestamp)}</span>}

      <div className="absolute top-2 right-2 flex opacity-0 transition-opacity group-hover/card:opacity-100">
        {!card.hidden && (
          <CardButton label={card.pinned ? 'Unpin' : 'Pin'} onClick={props.onTogglePin}>
            {card.pinned ? <PinOff /> : <Pin />}
          </CardButton>
        )}
        {!card.pinned && (
          <CardButton label={card.hidden ? 'Unhide' : 'Hide'} onClick={props.onToggleHide}>
            {card.hidden ? <Eye /> : <EyeOff />}
          </CardButton>
        )}
      </div>
    </div>
  )
}

function CardButton(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={props.label}
      title={props.label}
      // Keep the press from starting a drag or opening the topic.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        props.onClick()
      }}
      className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
    >
      {props.children}
    </button>
  )
}

function latestByTopic(messages: Record<number, Message> | undefined, streamId: number): Map<string, Message> {
  const out = new Map<string, Message>()
  for (const m of Object.values(messages ?? {})) {
    if (m.type !== 'stream' || m.stream_id !== streamId) continue
    const key = topicKey(m.subject)
    const prev = out.get(key)
    if (!prev || prev.id < m.id) out.set(key, m)
  }
  return out
}

const parser = new DOMParser()

/** Text of server HTML. DOMParser runs no scripts and loads no resources. */
function plainText(html: string): string {
  return (parser.parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function when(ts: number): string {
  return sameDay(ts, Date.now() / 1000) ? formatTime(ts) : formatDay(ts)
}

/** Number of columns in the first card grid, for Up/Down navigation. */
function gridColumns(container: HTMLElement | null): number {
  const grid = container?.querySelector<HTMLElement>('.grid')
  if (!grid) return 1
  return getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1
}
