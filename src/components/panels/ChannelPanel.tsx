import { Archive, Bell, Hash, Lock, LogOut, Plus, Settings2, Shield, Users, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ui } from '@/components/dialogs/ui'
import { UserAvatar } from '@/components/shell/Identity'
import { VirtualList } from '@/components/VirtualList'
import { PresenceDot } from '@/components/shell/Presence'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { errorText, formatDay } from '@/lib/format'
import { useRemPx } from '@/lib/text-scale'
import { sanitizeServerHtml } from '@/lib/html'
import { openExternalLink } from '@/lib/links'
import { openZulipTarget } from '@/lib/zulip-links'
import { cn } from '@/lib/utils'
import { clientFor, ensureSubscribers, setSubscribed } from '@/state/actions'
import { optimistic } from '@/state/optimistic'
import {
  canArchive,
  canEditContentSettings,
  canEditGroupSetting,
  canEditMetadata,
  canSetDefault,
  canSetRetention,
  canSetTopicsPolicy,
  canSubscribeOthers,
  canToggleSubscription,
  canUnsubscribeOthers,
  groupHasUser,
} from '@/state/permissions'
import { presenceOf, useApp, type Session } from '@/state/store'
import type { ChannelGroupSetting, Stream, Subscription, TopicsPolicy } from '@/zulip/types'
import { GroupSettingInput, Picker, SelectMenu, type PickerItem } from './controls'
import { PanelRow, PanelSection } from './PanelHost'
import { closePanels, openPanel, type ChannelSection } from './panel-store'

const SECTIONS: { id: ChannelSection; label: string; icon: typeof Bell }[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'personal', label: 'Personal', icon: Bell },
  { id: 'subscribers', label: 'Subscribers', icon: Users },
  { id: 'permissions', label: 'Permissions', icon: Shield },
]

type Props = { accountId: string; streamId: number }

/** A channel's settings, its subscribers and its permissions. */
export function ChannelPanel({ accountId, streamId, section }: Props & { section: ChannelSection }) {
  const session = useApp((s) => s.sessions[accountId])
  const subscription = session?.subscriptions[streamId]
  const sub = subscription ?? session?.otherStreams[streamId]
  if (!session || !sub) return <p className="p-5 text-muted-foreground">This channel does not exist, or you cannot see it.</p>
  const Icon = sub.invite_only ? Lock : Hash
  // Personal settings exist only for subscribers.
  const sections = SECTIONS.filter((s) => s.id !== 'personal' || subscription)
  if (section === 'personal' && !subscription) section = 'general'

  return (
    <>
      {/* On a phone the section list is a row of tabs above the content. */}
      <nav className="w-48 shrink-0 space-y-px border-r bg-shell/40 p-2 max-md:flex max-md:w-full max-md:gap-1 max-md:space-y-0 max-md:overflow-x-auto max-md:border-r-0 max-md:border-b">
        <div className="mb-2 flex h-7 items-center gap-1.5 px-2 text-[0.8125rem] font-medium max-md:hidden">
          <Icon className="size-4 shrink-0" style={{ color: subscription?.color }} strokeWidth={2.25} />
          <span className="truncate">{sub.name}</span>
        </div>
        {sections.map((s) => (
          <button
            key={s.id}
            onClick={() => openPanel({ kind: 'channel', accountId, streamId, section: s.id }, true)}
            className={cn(
              'flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[0.8125rem] text-muted-foreground hover:bg-foreground/5 hover:text-foreground max-md:w-auto max-md:shrink-0',
              section === s.id && 'bg-foreground/10 font-medium text-foreground',
            )}
          >
            <s.icon className="size-4" />
            {s.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-5">
        {section === 'general' && <General accountId={accountId} streamId={streamId} session={session} sub={sub} />}
        {section === 'personal' && subscription && <Personal accountId={accountId} streamId={streamId} session={session} sub={subscription} />}
        {section === 'subscribers' && <Subscribers accountId={accountId} streamId={streamId} session={session} sub={sub} />}
        {section === 'permissions' && <Permissions accountId={accountId} streamId={streamId} session={session} sub={sub} />}
      </div>
    </>
  )
}

type SectionProps = Props & { session: Session; sub: Stream }

/** Changes a channel setting: the change shows at once, and reverts on failure. */
function saveChannel(accountId: string, streamId: number, property: string, value: unknown, before: unknown, params: Record<string, unknown>, extra: Record<string, unknown> = {}, undoExtra: Record<string, unknown> = {}) {
  const event = (v: unknown, x: Record<string, unknown>) => ({ type: 'stream', op: 'update', stream_id: streamId, property, value: v, ...x })
  void optimistic(accountId, event(value, extra), event(before, undoExtra), () =>
    clientFor(accountId)!.updateStream(streamId, params as Record<string, string | number | boolean | object>),
  ).catch((err) => toast.error('Setting not saved', { description: errorText(err) }))
}

// --- General -----------------------------------------------------------------------

function General({ accountId, streamId, session, sub }: SectionProps) {
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === accountId)?.realmUrl ?? '')
  const rendered = sub.rendered_description
  const description = useMemo(() => (rendered ? sanitizeServerHtml(rendered, realmUrl) : null), [rendered, realmUrl])
  const editable = canEditMetadata(session, sub)
  const creator = sub.creator_id ? session.users[sub.creator_id]?.full_name : undefined
  const folders = session.folders.filter((f) => !f.is_archived || f.id === sub.folder_id)

  const subscribed = !!session.subscriptions[streamId]
  const toggleSubscription = async () => {
    if (subscribed && sub.invite_only) {
      const ok = await ui.confirm({
        title: `Unsubscribe from ${sub.name}?`,
        description: 'This channel is private. You may not be able to subscribe again.',
        confirmLabel: 'Unsubscribe',
        destructive: true,
      })
      if (!ok) return
    }
    try {
      await setSubscribed(accountId, sub.name, !subscribed)
    } catch (err) {
      toast.error(subscribed ? 'Not unsubscribed' : 'Not subscribed', { description: errorText(err) })
    }
  }

  const archive = async () => {
    const ok = await ui.confirm({
      title: `Archive ${sub.name}?`,
      description: 'Nobody can send, edit or move messages in an archived channel. It leaves the sidebar of all subscribers.',
      confirmLabel: 'Archive',
      destructive: true,
    })
    if (!ok) return
    try {
      await clientFor(accountId)!.archiveStream(streamId)
      closePanels()
    } catch (err) {
      toast.error('Channel not archived', { description: errorText(err) })
    }
  }

  return (
    <>
      <div className="space-y-2">
        {description ? (
          <div
            className="zulip-content text-muted-foreground"
            onClick={(e) => openZulipTarget(e, accountId, realmUrl) || openExternalLink(e)}
            dangerouslySetInnerHTML={{ __html: description }}
          />
        ) : (
          <p className="text-muted-foreground">No description.</p>
        )}
        <p className="text-[0.75rem] text-muted-foreground">
          {sub.date_created ? `Created ${creator ? `by ${creator} ` : ''}on ${formatDay(sub.date_created)}. ` : ''}
          {sub.stream_weekly_traffic != null && `${sub.stream_weekly_traffic} messages a week.`}
        </p>
      </div>

      {editable && (
        <PanelSection title="Details">
          <TextSetting
            key={`name-${sub.name}`}
            label="Name"
            initial={sub.name}
            maxLength={session.org.maxNameLength}
            onSave={(v) => clientFor(accountId)!.updateStream(streamId, { new_name: v })}
          />
          <TextSetting
            key={`description-${sub.description}`}
            label="Description"
            initial={sub.description}
            multiline
            maxLength={session.org.maxDescriptionLength}
            onSave={(v) => clientFor(accountId)!.updateStream(streamId, { description: v })}
          />
        </PanelSection>
      )}

      <PanelSection title="Settings">
        {session.featureLevel >= 389 && (
          <PanelRow label="Folder">
            <SelectMenu
              value={sub.folder_id ?? -1}
              disabled={!editable || sub.is_archived}
              options={[{ value: -1, label: 'None' }, ...folders.map((f) => ({ value: f.id, label: f.name }))]}
              onChange={(v) => {
                const next = v === -1 ? null : v
                saveChannel(accountId, streamId, 'folder_id', next, sub.folder_id ?? null, { folder_id: next })
              }}
            />
          </PanelRow>
        )}
        {sub.default_push_notifications !== undefined && (
          <PanelRow label="Mobile notifications for new subscribers" description="New subscribers get mobile notifications by default.">
            <Switch
              checked={sub.default_push_notifications}
              disabled={!session.role.admin || sub.is_archived}
              onCheckedChange={(v) =>
                saveChannel(accountId, streamId, 'default_push_notifications', v, !v, { default_push_notifications: v })
              }
            />
          </PanelRow>
        )}
      </PanelSection>

      <PanelSection title="Membership">
        {canToggleSubscription(session, sub) && (
          <PanelRow
            label={subscribed ? 'Unsubscribe' : 'Subscribe'}
            description={subscribed ? 'Remove this channel from your sidebar.' : 'Add this channel to your sidebar.'}
          >
            <Button variant={subscribed ? 'outline' : 'default'} size="sm" onClick={() => void toggleSubscription()}>
              {subscribed ? <LogOut /> : <Plus />}
              {subscribed ? 'Unsubscribe' : 'Subscribe'}
            </Button>
          </PanelRow>
        )}
        {canArchive(session, sub) && (
          <PanelRow label="Archive channel" description="Stops all activity. Messages stay readable and searchable.">
            <Button variant="destructive" size="sm" onClick={() => void archive()}>
              <Archive />
              Archive
            </Button>
          </PanelRow>
        )}
      </PanelSection>
    </>
  )
}

/** A text setting that saves on Enter or with its Save button. */
function TextSetting(props: { label: string; initial: string; multiline?: boolean; maxLength: number; onSave: (value: string) => Promise<unknown> }) {
  const [value, setValue] = useState(props.initial)
  const [saving, setSaving] = useState(false)
  const dirty = value.trim() !== props.initial.trim() && value.trim() !== ''

  const save = async () => {
    if (!dirty || saving) return
    setSaving(true)
    try {
      await props.onSave(value.trim())
    } catch (err) {
      toast.error(`${props.label} not saved`, { description: errorText(err) })
    } finally {
      setSaving(false)
    }
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (!props.multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void save()
    } else if (e.key === 'Escape' && dirty) {
      e.stopPropagation()
      setValue(props.initial)
    }
  }

  return (
    <div className="space-y-2 px-3 py-2.5">
      <div className="text-[0.8125rem]">{props.label}</div>
      {props.multiline ? (
        <Textarea value={value} maxLength={props.maxLength} onChange={(e) => setValue(e.target.value)} onKeyDown={onKeyDown} className="min-h-16 text-[0.8125rem]" />
      ) : (
        <Input value={value} maxLength={props.maxLength} onChange={(e) => setValue(e.target.value)} onKeyDown={onKeyDown} className="h-8 text-[0.8125rem]" />
      )}
      {dirty && (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setValue(props.initial)}>
            Cancel
          </Button>
          <Button size="sm" disabled={saving} onClick={() => void save()}>
            Save
          </Button>
        </div>
      )}
    </div>
  )
}

// --- Personal ----------------------------------------------------------------------

/** The channel colors that the Zulip web app offers. */
const COLORS = [
  '#76ce90', '#fae589', '#a6c7e5', '#e79ab5', '#bfd56f', '#f4ae55', '#b0a5fd', '#addfe5',
  '#f5ce6e', '#c2726a', '#94c849', '#bd86e5', '#ee7e4a', '#a6dcbf', '#95a5fd', '#53a063',
  '#9987e1', '#e4523d', '#c2c2c2', '#4f8de4', '#c6a8ad', '#e7cc4d', '#c8bebf', '#a47462',
]

/** Saves one of the user's settings for a channel; the change shows at once. */
function saveProperty(accountId: string, streamId: number, property: string, value: unknown, before: unknown) {
  const event = (v: unknown) => ({ type: 'subscription', op: 'update', stream_id: streamId, property, value: v })
  void optimistic(accountId, event(value), event(before), () =>
    clientFor(accountId)!.setSubscriptionProperty(streamId, property, value),
  ).catch((err) => toast.error('Setting not saved', { description: errorText(err) }))
}

function Personal({ accountId, streamId, session, sub }: Props & { session: Session; sub: Subscription }) {
  const st = session.settings
  const custom = useRef<HTMLInputElement>(null)

  // The native color input sends `change` once, when the user closes the picker.
  useEffect(() => {
    const input = custom.current
    if (!input) return
    const onChange = () => saveProperty(accountId, streamId, 'color', input.value, sub.color)
    input.addEventListener('change', onChange)
    return () => input.removeEventListener('change', onChange)
  }, [accountId, streamId, sub.color])

  // A null channel setting inherits the user's global setting.
  const toggle = (property: 'pin_to_top' | 'is_muted' | 'desktop_notifications' | 'audible_notifications' | 'wildcard_mentions_notify', label: string, inherited?: boolean) => {
    const raw = sub[property]
    const value = raw ?? inherited ?? false
    return (
      <PanelRow label={label} description={raw == null && inherited !== undefined ? 'Uses your default setting.' : undefined}>
        <Switch checked={value} onCheckedChange={(v) => saveProperty(accountId, streamId, property, v, raw)} />
      </PanelRow>
    )
  }

  return (
    <>
      <PanelSection title="Your settings">
        {toggle('pin_to_top', 'Pin to the top of the sidebar')}
        {toggle('is_muted', 'Mute')}
        <div className="space-y-2 px-3 py-2.5">
          <div className="text-[0.8125rem]">Color</div>
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                aria-label={c}
                onClick={() => c !== sub.color && saveProperty(accountId, streamId, 'color', c, sub.color)}
                className={cn('size-5 rounded-md ring-offset-2 ring-offset-popover', c === sub.color.toLowerCase() && 'ring-2 ring-foreground')}
                style={{ backgroundColor: c }}
              />
            ))}
            <label
              className={cn(
                'relative size-5 cursor-pointer overflow-hidden rounded-md border border-dashed ring-offset-2 ring-offset-popover',
                !COLORS.includes(sub.color.toLowerCase()) && 'ring-2 ring-foreground',
              )}
              style={{ backgroundColor: COLORS.includes(sub.color.toLowerCase()) ? undefined : sub.color }}
              title="Custom color"
            >
              <input ref={custom} type="color" defaultValue={sub.color} className="absolute inset-0 cursor-pointer opacity-0" />
            </label>
          </div>
        </div>
      </PanelSection>
      <PanelSection title="Notifications">
        {toggle('desktop_notifications', 'Desktop notifications', st.enable_stream_desktop_notifications)}
        {toggle('audible_notifications', 'Sounds', st.enable_stream_audible_notifications)}
        {toggle('wildcard_mentions_notify', 'Notify for @all and @everyone mentions', st.wildcard_mentions_notify)}
      </PanelSection>
    </>
  )
}

// --- Subscribers -------------------------------------------------------------------

const RANK = { active: 0, idle: 1, offline: 2 }
/** Subscriber row height in rem. */
const SUBSCRIBER_ROW_REM = 2.5
const collator = new Intl.Collator()

function Subscribers({ accountId, streamId, session, sub }: SectionProps) {
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === accountId)?.realmUrl ?? '')
  const remPx = useRemPx()

  useEffect(() => {
    void ensureSubscribers(accountId, streamId)
  }, [accountId, streamId])

  const loaded = session.subscribers[streamId]
  const subscribers = useMemo(
    () =>
      [...(loaded ?? [])]
        .filter((id) => session.users[id])
        .sort(
          (a, b) =>
            Number(session.users[a].is_bot) - Number(session.users[b].is_bot) ||
            RANK[presenceOf(session, a)] - RANK[presenceOf(session, b)] ||
            collator.compare(session.users[a].full_name, session.users[b].full_name),
        ),
    [session, loaded],
  )
  const avatar = (url: string | null) => (url ? new URL(url, realmUrl).toString() : null)
  const canAdd = canSubscribeOthers(session, sub) && !sub.is_archived
  const canRemove = canUnsubscribeOthers(session, sub) && !sub.is_archived

  const candidates = (): PickerItem[] => {
    if (!canAdd || !loaded) return []
    const current = new Set(loaded)
    return Object.values(session.users)
      .filter((u) => u.is_active !== false && !current.has(u.user_id))
      .sort((a, b) => Number(a.is_bot) - Number(b.is_bot) || collator.compare(a.full_name, b.full_name))
      .map((u) => ({
        key: String(u.user_id),
        label: u.full_name,
        detail: u.email,
        avatar: { src: u.avatar_url ? new URL(u.avatar_url, realmUrl).toString() : null, name: u.full_name },
      }))
  }

  const add = (key: string) => {
    clientFor(accountId)!
      .subscribeUsers(sub.name, [Number(key)])
      .catch((err) => toast.error('Not subscribed', { description: errorText(err) }))
  }
  const remove = (userId: number) => {
    clientFor(accountId)!
      .unsubscribeUsers(sub.name, [userId])
      .catch((err) => toast.error('Not unsubscribed', { description: errorText(err) }))
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center">
        <h3 className="text-[0.8125rem] font-medium">Subscribers{loaded ? ` (${subscribers.length})` : ''}</h3>
        <div className="ml-auto">{canAdd && loaded && <Picker label="Add subscribers" items={candidates} onPick={add} placeholder="Search users…" />}</div>
      </div>
      <div className="rounded-lg border">
        {!loaded && <PanelRow label="Loading…" />}
        <VirtualList
          items={subscribers}
          rowHeight={SUBSCRIBER_ROW_REM * remPx}
          getKey={(id) => id}
          // The list scrolls on its own beyond this height.
          className="max-h-[520px]"
          renderRow={(id) => {
            const u = session.users[id]
            return (
              <div className="group flex h-full items-center hover:bg-foreground/5">
                <button
                  data-ctx="user"
                  data-user-id={id}
                  onClick={() => openPanel({ kind: 'user', accountId, userId: id })}
                  className="flex h-full min-w-0 flex-1 items-center gap-2.5 px-3 text-left text-[0.8125rem]"
                >
                  <span className="relative">
                    <UserAvatar src={avatar(u.avatar_url)} name={u.full_name} className="size-6 rounded-md" />
                    <PresenceDot accountId={accountId} userId={id} className="absolute -right-0.5 -bottom-0.5 size-[7px] ring-2 ring-popover" />
                  </span>
                  <span className="truncate">{u.full_name}</span>
                  <span className="ml-auto truncate text-[0.75rem] text-muted-foreground">{u.email}</span>
                </button>
                {canRemove && id !== session.userId && (
                  <button
                    aria-label={`Unsubscribe ${u.full_name}`}
                    title="Unsubscribe"
                    onClick={() => remove(id)}
                    className="mr-2 rounded p-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-foreground/10 hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            )
          }}
        />
      </div>
    </section>
  )
}

// --- Permissions -------------------------------------------------------------------

const GROUP_LABELS: Record<ChannelGroupSetting, string> = {
  can_subscribe_group: 'Who can subscribe to this channel',
  can_add_subscribers_group: 'Who can subscribe anyone to this channel',
  can_remove_subscribers_group: 'Who can unsubscribe anyone from this channel',
  can_send_message_group: 'Who can post to this channel',
  can_create_topic_group: 'Who can start new topics',
  can_move_messages_within_channel_group: 'Who can move messages inside this channel',
  can_move_messages_out_of_channel_group: 'Who can move messages out of this channel',
  can_resolve_topics_group: 'Who can resolve topics in this channel',
  can_delete_any_message_group: 'Who can delete any message in this channel',
  can_delete_own_message_group: 'Who can delete their own messages in this channel',
  can_administer_channel_group: 'Who can administer this channel',
}

type Privacy = 'web-public' | 'public' | 'private-shared' | 'private-protected'

const PRIVACY: Record<Privacy, { label: string; is_private: boolean; is_web_public: boolean; history: boolean }> = {
  'web-public': { label: 'Web-public', is_private: false, is_web_public: true, history: true },
  public: { label: 'Public', is_private: false, is_web_public: false, history: true },
  'private-shared': { label: 'Private, shared history', is_private: true, is_web_public: false, history: true },
  'private-protected': { label: 'Private, protected history', is_private: true, is_web_public: false, history: false },
}

const EMPTY_TOPIC = '“general chat”'

function Permissions({ accountId, streamId, session, sub }: SectionProps) {
  const contentEditable = canEditContentSettings(session, sub) && !sub.is_archived
  const privacy: Privacy = sub.is_web_public
    ? 'web-public'
    : !sub.invite_only
      ? 'public'
      : sub.history_public_to_subscribers === false
        ? 'private-protected'
        : 'private-shared'
  const canWebPublic = session.org.webPublicEnabled && groupHasUser(session, session.org.groupSettings.can_create_web_public_channel_group)
  const privacyOptions = (Object.keys(PRIVACY) as Privacy[])
    .filter((p) => p !== 'web-public' || canWebPublic || privacy === 'web-public')
    .map((p) => ({ value: p, label: PRIVACY[p].label }))

  const setPrivacy = async (next: Privacy) => {
    const to = PRIVACY[next]
    if (sub.invite_only && !to.is_private) {
      const ok = await ui.confirm({
        title: `Make ${sub.name} ${next === 'web-public' ? 'web-public' : 'public'}?`,
        description: 'All past messages become visible to everyone who can see the channel, including messages sent while it was private.',
        confirmLabel: 'Change privacy',
        destructive: true,
      })
      if (!ok) return
    }
    const before = PRIVACY[privacy]
    saveChannel(
      accountId,
      streamId,
      'invite_only',
      to.is_private,
      before.is_private,
      { is_private: to.is_private, is_web_public: to.is_web_public, history_public_to_subscribers: to.history },
      { is_web_public: to.is_web_public, history_public_to_subscribers: to.history },
      { is_web_public: before.is_web_public, history_public_to_subscribers: before.history },
    )
  }

  const isDefault = session.defaultStreams.includes(streamId)
  const setDefault = (v: boolean) => {
    const event = (ids: number[]) => ({ type: 'default_streams', default_streams: ids })
    const before = session.defaultStreams
    void optimistic(accountId, event(v ? [...before, streamId] : before.filter((id) => id !== streamId)), event(before), () =>
      clientFor(accountId)!.updateStream(streamId, { is_default_stream: v }),
    ).catch((err) => toast.error('Setting not saved', { description: errorText(err) }))
  }

  const group = (setting: ChannelGroupSetting) =>
    sub[setting] !== undefined && (
      <PanelRow key={setting} label={GROUP_LABELS[setting]}>
        <GroupSettingInput accountId={accountId} streamId={streamId} setting={setting} editable={canEditGroupSetting(session, sub, setting)} />
      </PanelRow>
    )

  const orgTopics = session.org.topicsPolicy === 'disable_empty_topic' ? `no ${EMPTY_TOPIC} topic` : `allow ${EMPTY_TOPIC}`
  const topicsOptions: { value: TopicsPolicy; label: string }[] = [
    { value: 'inherit', label: `Organization default (${orgTopics})` },
    { value: 'allow_empty_topic', label: `Allow ${EMPTY_TOPIC}` },
    { value: 'disable_empty_topic', label: `No ${EMPTY_TOPIC} topic` },
    ...(session.featureLevel >= 404 ? [{ value: 'empty_topic_only' as const, label: `Only ${EMPTY_TOPIC} topic allowed` }] : []),
  ]

  return (
    <>
      {!canEditMetadata(session, sub) && (
        <p className="text-[0.75rem] text-muted-foreground">Only organization administrators and channel administrators can change these settings.</p>
      )}

      <PanelSection title="Subscription management">
        <PanelRow label="Who can access this channel" description={privacyDescription(privacy)}>
          <SelectMenu value={privacy} options={privacyOptions} disabled={!contentEditable} onChange={(v) => void setPrivacy(v)} />
        </PanelRow>
        {session.featureLevel >= 200 && (
          <PanelRow label="Default channel for new users">
            <Switch checked={isDefault} disabled={!canSetDefault(session, sub)} onCheckedChange={setDefault} />
          </PanelRow>
        )}
        {group('can_subscribe_group')}
        {group('can_add_subscribers_group')}
        {group('can_remove_subscribers_group')}
      </PanelSection>

      <PanelSection title="Messaging permissions">
        {group('can_send_message_group')}
        {group('can_create_topic_group')}
        {sub.topics_policy !== undefined && (
          <PanelRow label={`Allow posting to the ${EMPTY_TOPIC} topic?`}>
            <SelectMenu
              value={sub.topics_policy}
              options={topicsOptions}
              disabled={!canSetTopicsPolicy(session, sub)}
              onChange={(v) => saveChannel(accountId, streamId, 'topics_policy', v, sub.topics_policy, { topics_policy: v })}
            />
          </PanelRow>
        )}
      </PanelSection>

      <PanelSection title="Moderation permissions">
        {group('can_move_messages_within_channel_group')}
        {group('can_move_messages_out_of_channel_group')}
        {group('can_resolve_topics_group')}
        {group('can_delete_any_message_group')}
        {group('can_delete_own_message_group')}
      </PanelSection>

      <PanelSection title="Administrative permissions" description="Organization administrators can administer certain aspects of all channels.">
        {group('can_administer_channel_group')}
        <Retention accountId={accountId} streamId={streamId} session={session} sub={sub} />
      </PanelSection>
    </>
  )
}

function privacyDescription(p: Privacy): string {
  switch (p) {
    case 'web-public':
      return 'Anyone on the internet can read it. Members can join.'
    case 'public':
      return 'Members can join and read all messages. Guests must be subscribed.'
    case 'private-shared':
      return 'Subscribers only. New subscribers can read past messages.'
    case 'private-protected':
      return 'Subscribers only. New subscribers see messages sent after they join.'
  }
}

/** The message retention period: the organization's, forever, or a number of days. */
function Retention({ accountId, streamId, session, sub }: SectionProps) {
  const current = sub.message_retention_days ?? null
  const mode = current === null ? 'realm_default' : current === -1 ? 'unlimited' : 'custom'
  const [custom, setCustom] = useState(mode === 'custom' ? String(current) : '')
  const [showCustom, setShowCustom] = useState(mode === 'custom')
  const editable = canSetRetention(session, sub)
  const org = session.org.retentionDays
  const orgLabel = org === null || org === -1 ? 'forever' : `${org} days`

  const save = (value: number | null) => {
    const param = value === null ? 'realm_default' : value === -1 ? 'unlimited' : value
    saveChannel(accountId, streamId, 'message_retention_days', value, current, { message_retention_days: param })
  }
  const days = Number(custom)
  const customValid = Number.isInteger(days) && days > 0 && days !== current

  return (
    <div className="space-y-2 px-3 py-2">
      <div className="flex min-h-7 items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[0.8125rem]">Message retention period</div>
          {!editable && <div className="text-[0.75rem] text-muted-foreground">Only organization owners can change this setting.</div>}
        </div>
        <SelectMenu
          value={showCustom ? 'custom' : mode}
          disabled={!editable}
          options={[
            { value: 'realm_default', label: `Organization default (${orgLabel})` },
            { value: 'unlimited', label: 'Retain forever' },
            { value: 'custom', label: mode === 'custom' && !editable ? `${current} days` : 'Custom' },
          ]}
          onChange={(v) => {
            setShowCustom(v === 'custom')
            if (v === 'realm_default') save(null)
            else if (v === 'unlimited') save(-1)
          }}
        />
      </div>
      {editable && showCustom && (
        <div className="flex items-center justify-end gap-2">
          <Input
            type="number"
            min={1}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Days"
            className="h-7 w-24 text-[0.8125rem]"
          />
          <span className="text-[0.75rem] text-muted-foreground">days</span>
          <Button size="sm" disabled={!customValid} onClick={() => save(days)}>
            Save
          </Button>
        </div>
      )}
    </div>
  )
}
