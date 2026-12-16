import type { ChannelGroupSetting, GroupSettingValue, Message, Stream, UserGroup } from '@/zulip/types'
import type { Session } from './store'

// Channel permissions, as the Zulip web app computes them. The server makes
// the final decision; these rules only decide which controls are editable.

/** True when the user is in the group setting, directly or through subgroups. */
export function groupHasUser(s: Session, value: GroupSettingValue | undefined, userId = s.userId): boolean {
  if (value === undefined) return false
  const seen = new Set<number>()
  const inGroup = (id: number): boolean => {
    if (seen.has(id)) return false
    seen.add(id)
    const g = s.groups[id]
    if (!g || g.deactivated) return false
    return g.members.includes(userId) || g.direct_subgroup_ids.some(inGroup)
  }
  if (typeof value === 'number') return inGroup(value)
  return value.direct_members.includes(userId) || value.direct_subgroups.some(inGroup)
}

/** True when the user holds a channel permission. Guests never hold one that excludes them. */
function hasChannelPermission(s: Session, sub: Stream, setting: ChannelGroupSetting): boolean {
  if (s.role.guest && s.org.channelSettingConfig[setting]?.allow_everyone_group === false) return false
  return groupHasUser(s, sub[setting])
}

const isSubscribed = (s: Session, sub: Stream) => !!s.subscriptions[sub.stream_id]

/** Organization administrators administer every channel. */
export function canAdminister(s: Session, sub: Stream): boolean {
  return s.role.admin || hasChannelPermission(s, sub, 'can_administer_channel_group')
}

/** Access to the channel's name, description, settings and subscribers. */
export function hasMetadataAccess(s: Session, sub: Stream): boolean {
  if (sub.is_web_public) return true
  if (!s.role.guest && !sub.invite_only) return true
  if (isSubscribed(s, sub) || canAdminister(s, sub)) return true
  return hasChannelPermission(s, sub, 'can_add_subscribers_group') || hasChannelPermission(s, sub, 'can_subscribe_group')
}

/** Access to the channel's messages. Administering a private channel does not give it. */
export function hasContentAccess(s: Session, sub: Stream): boolean {
  if (sub.is_web_public || isSubscribed(s, sub)) return true
  if (!hasMetadataAccess(s, sub) || s.role.guest) return false
  if (hasChannelPermission(s, sub, 'can_add_subscribers_group') || hasChannelPermission(s, sub, 'can_subscribe_group')) return true
  return !sub.invite_only
}

/** Name, description, folder, archiving, and the settings that do not grant access. */
export function canEditMetadata(s: Session, sub: Stream): boolean {
  return hasMetadataAccess(s, sub) && canAdminister(s, sub)
}

/** Privacy, and the settings that grant access to messages. */
export function canEditContentSettings(s: Session, sub: Stream): boolean {
  return hasContentAccess(s, sub) && canAdminister(s, sub)
}

/** Settings that let users reach the channel's messages. */
const NEEDS_CONTENT_ACCESS: ChannelGroupSetting[] = ['can_subscribe_group', 'can_add_subscribers_group']

export function canEditGroupSetting(s: Session, sub: Stream, setting: ChannelGroupSetting): boolean {
  if (sub.is_archived) return false
  if (NEEDS_CONTENT_ACCESS.includes(setting)) return canEditContentSettings(s, sub)
  if (setting === 'can_delete_any_message_group' || setting === 'can_delete_own_message_group') {
    return canEditMetadata(s, sub) && (s.role.admin || groupHasUser(s, s.org.groupSettings.can_set_delete_message_policy_group))
  }
  return canEditMetadata(s, sub)
}

export function canSetTopicsPolicy(s: Session, sub: Stream): boolean {
  if (sub.is_archived) return false
  return canEditMetadata(s, sub) && (s.role.admin || groupHasUser(s, s.org.groupSettings.can_set_topics_policy_group))
}

/** Plan type 2 is Zulip Cloud Free, which has no retention settings. */
export function canSetRetention(s: Session, sub: Stream): boolean {
  return !sub.is_archived && s.role.owner && s.org.planType !== 2
}

/** Only public channels can be default channels. */
export function canSetDefault(s: Session, sub: Stream): boolean {
  return !sub.is_archived && s.role.admin && !sub.invite_only
}

export function canArchive(s: Session, sub: Stream): boolean {
  return !sub.is_archived && canEditMetadata(s, sub)
}

/**
 * Subscribing or unsubscribing oneself. A subscriber can always leave; others
 * can join the channels whose messages they can read.
 */
export function canToggleSubscription(s: Session, sub: Stream): boolean {
  return isSubscribed(s, sub) || (!sub.is_archived && hasContentAccess(s, sub))
}

/** Subscribing other users. */
export function canSubscribeOthers(s: Session, sub: Stream): boolean {
  if (!hasContentAccess(s, sub)) return false
  if (!s.role.guest && groupHasUser(s, s.org.groupSettings.can_add_subscribers_group)) return true
  return canAdminister(s, sub) || hasChannelPermission(s, sub, 'can_add_subscribers_group')
}

/** Unsubscribing other users. */
export function canUnsubscribeOthers(s: Session, sub: Stream): boolean {
  if (!hasMetadataAccess(s, sub)) return false
  return canAdminister(s, sub) || hasChannelPermission(s, sub, 'can_remove_subscribers_group')
}

// --- Moving messages ----------------------------------------------------------------

/**
 * True when the user holds an organization setting. An older server that
 * sends no such setting gets true: the server decides.
 */
function holdsOrgSetting(s: Session, name: string): boolean {
  const value = s.org.groupSettings[name]
  return value === undefined || groupHasUser(s, value)
}

/** Moving messages to another topic of the channel. */
export function canMoveInChannel(s: Session, sub: Stream): boolean {
  if (sub.is_archived) return false
  if (s.role.admin) return true
  return holdsOrgSetting(s, 'can_move_messages_between_topics_group') || hasChannelPermission(s, sub, 'can_move_messages_within_channel_group')
}

/** Moving messages out of the channel. */
export function canMoveOutOfChannel(s: Session, sub: Stream): boolean {
  if (sub.is_archived) return false
  if (s.role.admin) return true
  return holdsOrgSetting(s, 'can_move_messages_between_channels_group') || hasChannelPermission(s, sub, 'can_move_messages_out_of_channel_group')
}

/** True when a message sent at `timestamp` is still in the time limit of a move. */
export function inMoveLimit(s: Session, timestamp: number, toChannel: boolean): boolean {
  if (s.role.admin || s.role.moderator) return true
  const limit = toChannel ? s.realm.moveChannelLimitSeconds : s.realm.moveTopicLimitSeconds
  return limit === null || Date.now() / 1000 - timestamp < limit
}

// --- Deleting messages ------------------------------------------------------------

/**
 * Deleting a message. A user who can delete any message has no time limit;
 * the others can delete their own messages, and those of their bots, in
 * the organization's time limit. Messages of archived channels stay.
 */
export function canDeleteMessage(s: Session, m: Message): boolean {
  const sub = m.type === 'stream' && m.stream_id !== undefined ? (s.subscriptions[m.stream_id] ?? s.otherStreams[m.stream_id]) : undefined
  if (sub?.is_archived) return false

  // Before the setting existed, only administrators deleted others' messages.
  const anyValue = s.org.groupSettings.can_delete_any_message_group
  if (anyValue === undefined ? s.role.admin : groupHasUser(s, anyValue)) return true
  if (sub && hasChannelPermission(s, sub, 'can_delete_any_message_group')) return true

  const own = m.sender_id === s.userId || s.users[m.sender_id]?.bot_owner_id === s.userId
  if (!own) return false
  const ownAllowed =
    holdsOrgSetting(s, 'can_delete_own_message_group') || (!!sub && hasChannelPermission(s, sub, 'can_delete_own_message_group'))
  const limit = s.realm.deleteLimitSeconds
  return ownAllowed && (limit === null || Date.now() / 1000 - m.timestamp < limit)
}

// --- Group-setting values ----------------------------------------------------------

/** Names for system groups, as the web app shows them. */
export const SYSTEM_GROUP_LABELS: Record<string, string> = {
  'role:internet': 'Everyone on the internet',
  'role:everyone': 'Everyone including guests',
  'role:members': 'Everyone except guests',
  'role:fullmembers': 'Full members',
  'role:moderators': 'Moderators',
  'role:administrators': 'Administrators',
  'role:owners': 'Owners',
  'role:nobody': 'Nobody',
}

export function groupLabel(g: UserGroup): string {
  return g.is_system_group ? (SYSTEM_GROUP_LABELS[g.name] ?? g.name) : g.name
}

export function systemGroup(s: Session, name: string): UserGroup | undefined {
  return Object.values(s.groups).find((g) => g.is_system_group && g.name === name)
}

/** The users and groups in a group-setting value. The "nobody" group is empty. */
export function settingMembers(s: Session, value: GroupSettingValue | undefined): { users: number[]; groups: number[] } {
  if (value === undefined) return { users: [], groups: [] }
  if (typeof value === 'number') {
    return value === systemGroup(s, 'role:nobody')?.id ? { users: [], groups: [] } : { users: [], groups: [value] }
  }
  return { users: value.direct_members, groups: value.direct_subgroups }
}

/** The value the server stores for these users and groups. */
export function settingValue(s: Session, users: number[], groups: number[]): GroupSettingValue {
  if (users.length === 0 && groups.length === 1) return groups[0]
  if (users.length === 0 && groups.length === 0) {
    const nobody = systemGroup(s, 'role:nobody')
    if (nobody) return nobody.id
  }
  return { direct_members: users, direct_subgroups: groups }
}
