import { platform } from '@/platform'
import { convKeyOfMessage, dmKey, dmParticipants, topicKey } from '@/state/narrow'
import { dmTitle, isCrossView, streamView, topicPolicy, useApp, type Session } from '@/state/store'
import type { Message } from '@/zulip/types'

type Decision = { desktop: boolean; sound: boolean }

/** True for a message of a muted topic, or of a muted channel in a topic that is not unmuted or followed. */
export function isMuted(session: Session, m: Message): boolean {
  if (m.type !== 'stream' || m.stream_id === undefined) return false
  const policy = topicPolicy(session, m.stream_id, topicKey(m.subject))
  return policy === 1 || (!!session.subscriptions[m.stream_id]?.is_muted && policy !== 2 && policy !== 3)
}

/** Whether a message notifies, by the same rules as the Zulip web app. */
function decide(session: Session, m: Message): Decision {
  const none = { desktop: false, sound: false }
  if (m.sender_id === session.userId || m.flags.includes('read')) return none
  const st = session.settings

  // Direct messages and personal mentions always follow the DM and mention setting.
  const personal = m.type === 'private' || m.flags.includes('mentioned')
  if (personal) return { desktop: st.enable_desktop_notifications, sound: st.enable_sounds }

  if (m.type !== 'stream' || m.stream_id === undefined) return none
  const sub = session.subscriptions[m.stream_id]
  const policy = topicPolicy(session, m.stream_id, topicKey(m.subject))
  if (isMuted(session, m)) return none

  const wildcard = m.flags.some((f) => f.endsWith('wildcard_mentioned'))
  if (wildcard && (sub?.wildcard_mentions_notify ?? st.wildcard_mentions_notify)) {
    return { desktop: st.enable_desktop_notifications, sound: st.enable_sounds }
  }
  if (policy === 3) {
    return { desktop: st.enable_followed_topic_desktop_notifications, sound: st.enable_followed_topic_audible_notifications }
  }
  return {
    desktop: sub?.desktop_notifications ?? st.enable_stream_desktop_notifications,
    sound: sub?.audible_notifications ?? st.enable_stream_audible_notifications,
  }
}

/** Plain text of server HTML. DOMParser runs no scripts and loads nothing. */
function plainText(html: string): string {
  return (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/**
 * True when the user sees the message's conversation: the window has focus
 * and the conversation's column, in the active view, has focus.
 */
export function isViewing(accountId: string, m: Message): boolean {
  const state = useApp.getState()
  const session = state.sessions[accountId]
  if (!session) return false
  const view = state.activeView[accountId]
  let key: string | null = null
  if (view && isCrossView(view)) key = convKeyOfMessage(m, session.userId)
  else if (m.type === 'stream' && m.stream_id !== undefined && view === streamView(m.stream_id)) key = topicKey(m.subject)
  else if (m.type === 'private' && view === 'dm') key = dmKey(dmParticipants(m, session.userId))
  return document.hasFocus() && state.activeAccountId === accountId && key !== null && state.focusedColumn[accountId] === key
}

/**
 * True when the message belongs to what the active view shows: the channel
 * of a channel view, any direct message in the DM view, and in other views,
 * the focused conversation (see isViewing).
 */
export function inActiveView(accountId: string, m: Message): boolean {
  const state = useApp.getState()
  if (state.activeAccountId !== accountId) return false
  const view = state.activeView[accountId]
  if (view && !isCrossView(view) && view !== 'dm') return m.type === 'stream' && view === streamView(m.stream_id ?? -1)
  if (view === 'dm') return m.type === 'private'
  return isViewing(accountId, m)
}

/**
 * Shows a desktop notification for a new message when the rules say so and
 * the user is not looking at its conversation.
 */
export async function notifyForMessage(accountId: string, m: Message): Promise<void> {
  const state = useApp.getState()
  const session = state.sessions[accountId]
  if (!session || isViewing(accountId, m)) return

  const { desktop, sound } = decide(session, m)
  // A sound comes only with a notification; the plugin plays it with the banner.
  if (!desktop) return

  const account = state.accounts.find((a) => a.id === accountId)
  const multipleAccounts = state.accounts.length > 1
  let title: string
  if (m.type === 'stream' && m.stream_id !== undefined) {
    const channel = session.subscriptions[m.stream_id]?.name ?? ''
    title = `${m.sender_full_name} (#${channel} › ${m.subject || 'general chat'})`
  } else {
    const others = dmParticipants(m, session.userId)
    title = others.length > 1 ? `${m.sender_full_name} (to ${dmTitle(session, others)})` : m.sender_full_name
  }
  const body =
    m.type === 'private' && !session.settings.pm_content_in_desktop_notifications ? 'New direct message' : plainText(m.content)

  await platform.notify({
    // With several organizations, the title says which one.
    title: multipleAccounts && account ? `${title} · ${account.realmName}` : title,
    body: body.slice(0, 300),
    sound,
  })
}

/** Badge count of one account, by its "unread count badge" setting. */
function badgeCount(session: Session): number {
  const mode = session.settings.desktop_icon_count_display
  if (mode === 4) return 0
  let count = 0
  for (const ids of Object.values(session.unreadDm)) count += ids.length
  const counted = new Set(Object.values(session.unreadDm).flat())
  for (const id of session.unreadMentions) if (!counted.has(id)) count++
  for (const [sid, byTopic] of Object.entries(session.unread)) {
    const streamId = Number(sid)
    const sub = session.subscriptions[streamId]
    for (const [key, ids] of Object.entries(byTopic)) {
      const policy = topicPolicy(session, streamId, key)
      const muted = policy === 1 || (!!sub?.is_muted && policy < 2)
      const include = mode === 1 ? !muted : mode === 2 && policy === 3
      if (include) for (const id of ids) if (!counted.has(id) && !session.unreadMentions.includes(id)) count++
    }
  }
  return count
}

/** Keeps the dock badge, or the tab title, at the unread count of all accounts. */
export function startBadge(): () => void {
  let last = -1
  let scheduled = false
  const update = () => {
    scheduled = false
    const sessions = Object.values(useApp.getState().sessions)
    const total = sessions.reduce((n, s) => n + badgeCount(s), 0)
    if (total === last) return
    last = total
    platform.setBadge(total)
  }
  return useApp.subscribe((s, prev) => {
    if (s.sessions === prev.sessions || scheduled) return
    scheduled = true
    // At most one count per second, as events arrive in bursts.
    setTimeout(update, 1000)
  })
}
