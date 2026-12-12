import { Hash, Lock } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { UserAvatar } from '@/components/shell/Identity'
import { PresenceDot } from '@/components/shell/Presence'
import { Switch } from '@/components/ui/switch'
import { sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { clientFor, ensureSubscribers } from '@/state/actions'
import { optimistic } from '@/state/optimistic'
import { presenceOf, useApp } from '@/state/store'
import { PanelRow, PanelSection } from './PanelHost'
import { openPanel } from './panel-store'

/** Saves one of the user's settings for a channel; the change shows at once. */
function saveProperty(accountId: string, streamId: number, property: string, value: boolean, before: unknown) {
  const event = (v: unknown) => ({ type: 'subscription', op: 'update', stream_id: streamId, property, value: v })
  void optimistic(accountId, event(value), event(before), () =>
    clientFor(accountId)!.setSubscriptionProperty(streamId, property, value),
  ).catch((err) => toast.error('Setting not saved', { description: err instanceof Error ? err.message : String(err) }))
}

const RANK = { active: 0, idle: 1, offline: 2 }

/** A channel: its description, the user's settings for it, and its subscribers. */
export function ChannelPanel({ accountId, streamId }: { accountId: string; streamId: number }) {
  const session = useApp((s) => s.sessions[accountId])
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === accountId)?.realmUrl ?? '')
  const sub = session?.subscriptions[streamId]

  useEffect(() => {
    void ensureSubscribers(accountId, streamId)
  }, [accountId, streamId])

  const rendered = sub?.rendered_description
  const description = useMemo(() => (rendered ? sanitizeServerHtml(rendered, realmUrl) : null), [rendered, realmUrl])
  const subscribers = useMemo(() => {
    if (!session) return []
    return (session.subscribers[streamId] ?? [])
      .filter((id) => session.users[id] && !session.users[id].is_bot)
      .sort(
        (a, b) =>
          RANK[presenceOf(session, a)] - RANK[presenceOf(session, b)] ||
          session.users[a].full_name.localeCompare(session.users[b].full_name),
      )
  }, [session, streamId])

  if (!session || !sub) return <p className="p-5 text-muted-foreground">You are not subscribed to this channel.</p>
  const Icon = sub.invite_only ? Lock : Hash
  const st = session.settings

  // A null channel setting inherits the user's global setting.
  const toggle = (property: 'pin_to_top' | 'is_muted' | 'desktop_notifications' | 'audible_notifications', label: string, inherited?: boolean) => {
    const raw = sub[property]
    const value = raw ?? inherited ?? false
    return (
      <PanelRow label={label} description={raw == null && inherited !== undefined ? 'Uses your default setting.' : undefined}>
        <Switch checked={value} onCheckedChange={(v) => saveProperty(accountId, streamId, property, v, raw)} />
      </PanelRow>
    )
  }

  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-5">
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-lg font-medium">
          <Icon className="size-5" style={{ color: sub.color }} strokeWidth={2.25} />
          {sub.name}
        </div>
        {description && (
          <div className="zulip-content text-muted-foreground" onClick={openExternalLink} dangerouslySetInnerHTML={{ __html: description }} />
        )}
      </div>

      <PanelSection title="Your settings">
        {toggle('pin_to_top', 'Pin to the top of the sidebar')}
        {toggle('is_muted', 'Mute')}
        {toggle('desktop_notifications', 'Desktop notifications', st.enable_stream_desktop_notifications)}
        {toggle('audible_notifications', 'Sounds', st.enable_stream_audible_notifications)}
      </PanelSection>

      <PanelSection title={`Subscribers${session.subscribers[streamId] ? ` (${subscribers.length})` : ''}`}>
        {!session.subscribers[streamId] && <PanelRow label="Loading…" />}
        {subscribers.map((id) => {
          const u = session.users[id]
          return (
            <button
              key={id}
              data-ctx="user"
              data-user-id={id}
              onClick={() => openPanel({ kind: 'user', accountId, userId: id })}
              className="flex h-10 w-full items-center gap-2.5 px-3 text-left text-[13px] hover:bg-foreground/5"
            >
              <span className="relative">
                <UserAvatar src={u.avatar_url ? new URL(u.avatar_url, realmUrl).toString() : null} name={u.full_name} className="size-6 rounded-md" />
                <PresenceDot accountId={accountId} userId={id} className="absolute -right-0.5 -bottom-0.5 size-[7px] ring-2 ring-popover" />
              </span>
              <span className="truncate">{u.full_name}</span>
              <span className="ml-auto truncate text-[12px] text-muted-foreground">{u.email}</span>
            </button>
          )
        })}
      </PanelSection>
    </div>
  )
}
