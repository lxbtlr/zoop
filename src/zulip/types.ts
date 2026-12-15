// Subset of the Zulip API types that Zoop uses.
// Reference: https://zulip.com/api/

export type ServerSettings = {
  realm_name: string
  realm_icon: string
  realm_uri?: string
  realm_url?: string
  realm_description?: string
  zulip_version: string
  zulip_feature_level: number
  require_email_format_usernames: boolean
  authentication_methods: Record<string, boolean>
  external_authentication_methods?: {
    name: string
    display_name: string
    display_icon: string | null
    login_url: string
  }[]
}

export type User = {
  user_id: number
  email: string
  full_name: string
  avatar_url: string | null
  is_bot: boolean
  /** The user who owns the bot. Present for bots. */
  bot_owner_id?: number | null
  is_active?: boolean
  timezone?: string
  /** 100 owner, 200 administrator, 300 moderator, 400 member, 600 guest. */
  role?: number
}

/**
 * A group-setting value: a user group id, or the users and groups that
 * together hold the permission.
 */
export type GroupSettingValue = number | { direct_members: number[]; direct_subgroups: number[] }

export type UserGroup = {
  id: number
  name: string
  description: string
  /** Direct members only. Members of subgroups are not in this list. */
  members: number[]
  direct_subgroup_ids: number[]
  is_system_group: boolean
  deactivated?: boolean
}

/** The channel permission settings, in the order the web app shows them. */
export const CHANNEL_GROUP_SETTINGS = [
  'can_subscribe_group',
  'can_add_subscribers_group',
  'can_remove_subscribers_group',
  'can_send_message_group',
  'can_create_topic_group',
  'can_move_messages_within_channel_group',
  'can_move_messages_out_of_channel_group',
  'can_resolve_topics_group',
  'can_delete_any_message_group',
  'can_delete_own_message_group',
  'can_administer_channel_group',
] as const

export type ChannelGroupSetting = (typeof CHANNEL_GROUP_SETTINGS)[number]

/** How the server limits the values of one permission setting. */
export type PermissionSettingConfig = {
  require_system_group: boolean
  allow_internet_group: boolean
  allow_nobody_group: boolean
  allow_everyone_group: boolean
  allowed_system_groups: string[]
}

export type TopicsPolicy = 'inherit' | 'allow_empty_topic' | 'disable_empty_topic' | 'empty_topic_only'

export type Stream = {
  stream_id: number
  name: string
  description: string
  rendered_description?: string
  invite_only: boolean
  is_web_public?: boolean
  history_public_to_subscribers?: boolean
  is_archived?: boolean
  creator_id?: number | null
  date_created?: number
  stream_weekly_traffic?: number | null
  /** Channel folder, from feature level 389. */
  folder_id?: number | null
  /** Feature level 394. Peer events keep it current. */
  subscriber_count?: number
  /** Null: the organization's setting. -1: forever. */
  message_retention_days?: number | null
  topics_policy?: TopicsPolicy
  default_push_notifications?: boolean
} & Partial<Record<ChannelGroupSetting, GroupSettingValue>>

export type ChannelFolder = {
  id: number
  name: string
  /** Display order, lower first. Absent before feature level 414. */
  order?: number
  is_archived: boolean
}

export type RealmEmoji = {
  id: string
  name: string
  source_url: string
  deactivated: boolean
}

export type Subscription = Stream & {
  color: string
  pin_to_top: boolean
  is_muted: boolean
  in_home_view?: boolean
  /** Per-channel notification overrides. Null: use the user's global setting. */
  desktop_notifications?: boolean | null
  audible_notifications?: boolean | null
  wildcard_mentions_notify?: boolean | null
}

export type ReactionType = 'unicode_emoji' | 'realm_emoji' | 'zulip_extra_emoji'

export type Reaction = {
  emoji_name: string
  emoji_code: string
  reaction_type: ReactionType
  user_id: number
}

/** Per-topic setting: 0 none, 1 muted, 2 unmuted, 3 followed. */
export type VisibilityPolicy = 0 | 1 | 2 | 3

export type UserTopic = {
  stream_id: number
  topic_name: string
  last_updated: number
  visibility_policy: VisibilityPolicy
}

/** The notification part of the user's settings. */
export type NotificationSettings = {
  /** Desktop notifications for DMs and mentions. */
  enable_desktop_notifications: boolean
  enable_sounds: boolean
  pm_content_in_desktop_notifications: boolean
  /** Dock badge: 1 all unread, 2 DMs, mentions and followed topics, 3 DMs and mentions, 4 none. */
  desktop_icon_count_display: number
  enable_stream_desktop_notifications: boolean
  enable_stream_audible_notifications: boolean
  enable_followed_topic_desktop_notifications: boolean
  enable_followed_topic_audible_notifications: boolean
  wildcard_mentions_notify: boolean
}

/** Presence of one user, in Zulip's modern format: UNIX timestamps. */
export type PresenceTimes = { active_timestamp: number; idle_timestamp: number }

export type UserStatus = {
  away?: boolean
  status_text?: string
  emoji_name?: string
  emoji_code?: string
  reaction_type?: ReactionType
}

/**
 * Data attached to a message after it sends. For a widget (`msg_type`
 * "widget"), the first submessage defines the poll or to-do list and the
 * later ones are its votes, new options, new tasks and strikes. `content` is JSON.
 */
export type Submessage = {
  /** Negative for an optimistic local copy, before the server's event arrives. */
  id: number
  message_id: number
  sender_id: number
  msg_type: string
  content: string
}

export type Message = {
  id: number
  sender_id: number
  sender_full_name: string
  sender_email: string
  avatar_url: string | null
  content: string
  content_type: string
  timestamp: number
  type: 'stream' | 'private'
  stream_id?: number
  /** Topic name. The API calls it `subject`. */
  subject: string
  display_recipient: string | { id: number; email: string; full_name: string }[]
  flags: string[]
  reactions: Reaction[]
  submessages?: Submessage[]
  last_edit_timestamp?: number
  /** True for a local echo: sent, but not yet confirmed by the server. */
  local_echo?: boolean
  /** Content with search matches highlighted. Present in search results. */
  match_content?: string
  /** Topic with search matches highlighted. Present in search results. */
  match_subject?: string
}

export type UnreadStreamEntry = {
  stream_id: number
  topic: string
  unread_message_ids: number[]
}

export type RegisterResponse = {
  queue_id: string
  last_event_id: number
  zulip_feature_level: number
  realm_name: string
  realm_icon_url: string
  user_id: number
  email: string
  full_name: string
  realm_users: User[]
  is_admin?: boolean
  is_owner?: boolean
  is_moderator?: boolean
  is_guest?: boolean
  realm_user_groups?: UserGroup[]
  /** Ids of the channels that new users join. */
  realm_default_streams?: number[]
  realm_topics_policy?: 'allow_empty_topic' | 'disable_empty_topic'
  /** -1 or null: forever. */
  realm_message_retention_days?: number | null
  realm_can_add_subscribers_group?: GroupSettingValue
  realm_can_set_topics_policy_group?: GroupSettingValue
  realm_can_set_delete_message_policy_group?: GroupSettingValue
  realm_can_create_public_channel_group?: GroupSettingValue
  realm_can_create_private_channel_group?: GroupSettingValue
  realm_can_create_web_public_channel_group?: GroupSettingValue
  realm_enable_spectator_access?: boolean
  server_web_public_streams_enabled?: boolean
  realm_plan_type?: number
  server_supported_permission_settings?: { stream?: Record<string, PermissionSettingConfig> }
  max_stream_name_length?: number
  max_stream_description_length?: number
  /** System bots shared by all realms, such as Notification Bot. */
  cross_realm_bots?: User[]
  subscriptions: Subscription[]
  /** Channels the user left, and channels the user can see but never joined. */
  unsubscribed?: Stream[]
  never_subscribed?: Stream[]
  unread_msgs: {
    streams: UnreadStreamEntry[]
    /** Unread messages that mention the user. */
    mentions?: number[]
    pms: { other_user_id?: number; sender_id?: number; unread_message_ids: number[] }[]
    huddles: { user_ids_string: string; unread_message_ids: number[] }[]
  }
  /** Recent DM conversations. `user_ids` excludes the current user. */
  recent_private_conversations?: { user_ids: number[]; max_message_id: number }[]
  channel_folders?: ChannelFolder[]
  realm_emoji?: Record<string, RealmEmoji>
  max_file_upload_size_mib?: number
  user_topics?: UserTopic[]
  starred_messages?: number[]
  user_settings?: Partial<NotificationSettings>
  /** Keyed by user id, because Zoop registers with `slim_presence`. */
  presences?: Record<string, PresenceTimes>
  /** Feature level 263. */
  presence_last_update_id?: number
  server_presence_ping_interval_seconds?: number
  server_presence_offline_threshold_seconds?: number
  user_status?: Record<string, UserStatus>
  server_typing_started_wait_period_milliseconds?: number
  server_typing_stopped_wait_period_milliseconds?: number
  server_typing_started_expiry_period_milliseconds?: number
  /** URL of Zulip's Unicode emoji table (`code_to_names`). Feature level 140. */
  server_emoji_data_url?: string
  realm_allow_message_editing?: boolean
  /** Seconds after sending that a message stays editable. Null: no limit. */
  realm_message_content_edit_limit_seconds?: number | null
  /** Seconds after sending that a message stays deletable. Null: no limit. */
  realm_message_content_delete_limit_seconds?: number | null
  /** Seconds after sending that a message can move to another topic. Null: no limit. Feature level 162. */
  realm_move_messages_within_stream_limit_seconds?: number | null
  /** Seconds after sending that a message can move to another channel. Null: no limit. Feature level 162. */
  realm_move_messages_between_streams_limit_seconds?: number | null
  max_message_id: number
}

export type ZulipEvent = { id: number; type: string; op?: string; [key: string]: unknown }

export type Narrow = { operator: string; operand: string | number | number[]; negated?: boolean }[]

export type GetMessagesResponse = {
  messages: Message[]
  found_oldest: boolean
  found_newest: boolean
  found_anchor: boolean
}
