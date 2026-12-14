import { Globe, Hash, Lock, Search, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { VirtualList } from '@/components/VirtualList'
import { Button } from '@/components/ui/button'
import { errorText } from '@/lib/format'
import { useRemPx } from '@/lib/text-scale'
import { cn } from '@/lib/utils'
import { selectView, setSubscribed } from '@/state/actions'
import { canToggleSubscription } from '@/state/permissions'
import { streamView, useApp, type Session } from '@/state/store'
import type { Stream, Subscription } from '@/zulip/types'
import { SelectMenu } from './controls'
import { closePanels, openPanel, type ChannelFilter } from './panel-store'

const FILTERS: { id: ChannelFilter; label: string }[] = [
  { id: 'not-subscribed', label: 'Not subscribed' },
  { id: 'subscribed', label: 'Subscribed' },
  { id: 'all', label: 'All' },
]

type Sort = 'name' | 'subscribers' | 'traffic'

/** Row height in rem. */
const ROW_REM = 3.5
const collator = new Intl.Collator()

/** Every channel the user can see, to find, join and leave channels. */
export function ChannelBrowser({ accountId, filter }: { accountId: string; filter: ChannelFilter }) {
  const session = useApp((s) => s.sessions[accountId])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('name')
  const remPx = useRemPx()

  const channels = useMemo(() => {
    if (!session) return []
    const subscribed = Object.values(session.subscriptions)
    const others = Object.values(session.otherStreams)
    const pool: Stream[] = filter === 'subscribed' ? subscribed : filter === 'not-subscribed' ? others : [...subscribed, ...others]
    const q = query.trim().toLowerCase()
    const matches = q ? pool.filter((c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)) : pool
    return [...matches].sort((a, b) => {
      if (sort === 'subscribers') return (b.subscriber_count ?? 0) - (a.subscriber_count ?? 0)
      if (sort === 'traffic') return (b.stream_weekly_traffic ?? 0) - (a.stream_weekly_traffic ?? 0)
      return collator.compare(a.name, b.name)
    })
  }, [session, filter, query, sort])

  if (!session) return <p className="p-5 text-muted-foreground">Not connected.</p>

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <div className="flex h-7 items-center rounded-md bg-muted p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => openPanel({ kind: 'channels', accountId, filter: f.id }, true)}
              className={cn(
                'h-6 rounded-[5px] px-2.5 text-[0.75rem] text-muted-foreground transition-colors hover:text-foreground',
                filter === f.id && 'bg-background text-foreground shadow-sm',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter channels"
            spellCheck={false}
            className="h-7 w-48 rounded-md border bg-input/30 pr-2 pl-7 text-[0.75rem] outline-none placeholder:text-muted-foreground focus:border-foreground/20"
          />
        </div>
        <SelectMenu<Sort>
          value={sort}
          onChange={setSort}
          options={[
            { value: 'name', label: 'By name' },
            { value: 'subscribers', label: 'By subscribers' },
            { value: 'traffic', label: 'By weekly traffic' },
          ]}
        />
      </div>
      {channels.length === 0 ? (
        <p className="p-5 text-muted-foreground">{query ? 'No channels match.' : 'No channels here.'}</p>
      ) : (
        <VirtualList
          items={channels}
          rowHeight={ROW_REM * remPx}
          getKey={(c) => c.stream_id}
          className="min-h-0 flex-1 px-2 py-1"
          renderRow={(c) => <ChannelRow accountId={accountId} session={session} channel={c} />}
        />
      )}
    </div>
  )
}

function ChannelRow({ accountId, session, channel }: { accountId: string; session: Session; channel: Stream }) {
  const [busy, setBusy] = useState(false)
  const subscription = session.subscriptions[channel.stream_id] as Subscription | undefined
  const Icon = channel.is_web_public ? Globe : channel.invite_only ? Lock : Hash

  const open = () => {
    // A subscribed channel opens in the main view; another one opens its details.
    if (subscription) {
      selectView(accountId, streamView(channel.stream_id))
      closePanels()
    } else {
      openPanel({ kind: 'channel', accountId, streamId: channel.stream_id })
    }
  }
  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setBusy(true)
    try {
      await setSubscribed(accountId, channel.name, !subscription)
    } catch (err) {
      toast.error(subscription ? 'Not unsubscribed' : 'Not subscribed', { description: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === 'Enter' && open()}
      data-ctx={subscription ? 'channel' : undefined}
      data-stream-id={subscription ? channel.stream_id : undefined}
      className="group flex h-full cursor-pointer items-center gap-3 rounded-md px-3 hover:bg-foreground/5"
    >
      <Icon className="size-4 shrink-0" style={{ color: subscription?.color }} strokeWidth={2.25} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[0.8125rem] font-medium">{channel.name}</div>
        <div className="truncate text-[0.75rem] text-muted-foreground">{channel.description || 'No description.'}</div>
      </div>
      <div className="flex shrink-0 items-center gap-3 text-[0.75rem] text-muted-foreground tabular-nums">
        {channel.stream_weekly_traffic != null && <span title="Messages a week">{channel.stream_weekly_traffic}/wk</span>}
        {channel.subscriber_count !== undefined && (
          <span className="flex items-center gap-1" title="Subscribers">
            <Users className="size-3.5" />
            {channel.subscriber_count}
          </span>
        )}
      </div>
      {canToggleSubscription(session, channel) && (
        <Button
          size="sm"
          variant={subscription ? 'outline' : 'default'}
          disabled={busy}
          onClick={(e) => void toggle(e)}
          className="w-24 shrink-0"
        >
          {subscription ? 'Unsubscribe' : 'Subscribe'}
        </Button>
      )}
    </div>
  )
}
