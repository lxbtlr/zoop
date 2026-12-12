import { Hash, LayoutGrid, Lock, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTopicStrip } from '@/hooks/useTopicStrip'
import { setDisplayedOrder } from '@/lib/column-focus'
import { modKey } from '@/lib/platform'
import { ensureTopics, setDraftOpen, setOverviewOpen } from '@/state/actions'
import { setApp, useApp, type Account } from '@/state/store'
import { NewTopicColumn, DRAFT_KEY } from './NewTopicColumn'
import { Overview } from './Overview'
import { TopicColumn } from './TopicColumn'

/** The main panel: a header for the selected channel and its topic columns. */
export function TopicStrip({ account }: { account: Account }) {
  const streamId = useApp((s) => s.activeStream[account.id] ?? null)
  const sub = useApp((s) => (streamId == null ? undefined : s.sessions[account.id]?.subscriptions[streamId]))
  const overviewOpen = useApp((s) => s.overviewOpen)

  if (streamId == null || !sub) {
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

  const Icon = sub.invite_only ? Lock : Hash
  return (
    <div className="relative flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-3.5">
        <Icon className="size-4 shrink-0" style={{ color: sub.color }} strokeWidth={2.25} />
        <span className="truncate font-medium">{sub.name}</span>
        <TopicCount accountId={account.id} streamId={streamId} />
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setDraftOpen(account.id, true)}>
            <Plus />
            New topic
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Topic overview" onClick={() => setOverviewOpen(true)}>
                <LayoutGrid />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              Topic overview <span className="ml-2 text-muted-foreground">{modKey}E</span>
            </TooltipContent>
          </Tooltip>
        </div>
      </header>

      <Columns key={streamId} account={account} streamId={streamId} streamName={sub.name} color={sub.color} />

      {overviewOpen && <Overview account={account} streamId={streamId} streamName={sub.name} />}
    </div>
  )
}

function TopicCount({ accountId, streamId }: { accountId: string; streamId: number }) {
  const count = useApp((s) => s.sessions[accountId]?.topics[streamId]?.list.length)
  if (!count) return null
  return (
    <span className="text-muted-foreground">
      {count} {count === 1 ? 'topic' : 'topics'}
    </span>
  )
}

function Columns(props: { account: Account; streamId: number; streamName: string; color: string }) {
  const { account, streamId } = props
  const status = useApp((s) => s.sessions[account.id]?.status)
  const topics = useApp((s) => s.sessions[account.id]?.topics[streamId])
  const focusedKey = useApp((s) => s.focusedTopic[account.id])
  const draftOpen = useApp((s) => s.draftOpen[account.id] ?? false)

  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null)
  const [pointerInside, setPointerInside] = useState(false)
  const [focusInside, setFocusInside] = useState(false)
  const entries = useTopicStrip(account.id, streamId, pointerInside || focusInside)

  useEffect(() => {
    if (status === 'live' && (!topics || topics.stale)) void ensureTopics(account.id, streamId)
  }, [status, topics, account.id, streamId])

  useEffect(() => {
    setDisplayedOrder([...(draftOpen ? [DRAFT_KEY] : []), ...entries.map((e) => e.key)])
  }, [entries, draftOpen])

  if (!topics || (topics.loading && topics.list.length === 0)) {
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

  return (
    <div
      ref={setScrollRoot}
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onFocus={() => setFocusInside(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusInside(false)
      }}
      className="flex min-h-0 flex-1 snap-x snap-proximity overflow-x-auto overflow-y-hidden"
    >
      {draftOpen && <NewTopicColumn account={account} streamId={streamId} streamName={props.streamName} />}
      {entries.map((entry) => (
        <TopicColumn
          key={entry.key}
          account={account}
          streamId={streamId}
          streamName={props.streamName}
          color={props.color}
          entry={entry}
          focused={entry.key === focusedKey}
          scrollRoot={scrollRoot}
        />
      ))}
      {entries.length === 0 && !draftOpen && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
          <p>No topics in this channel yet.</p>
          <Button variant="outline" size="sm" onClick={() => setDraftOpen(account.id, true)}>
            <Plus />
            Start a topic
          </Button>
        </div>
      )}
    </div>
  )
}
