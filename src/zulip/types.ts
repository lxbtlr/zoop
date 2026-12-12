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
  is_active?: boolean
  timezone?: string
}

export type Stream = {
  stream_id: number
  name: string
  description: string
  rendered_description?: string
  invite_only: boolean
  is_web_public?: boolean
}

export type Subscription = Stream & {
  color: string
  pin_to_top: boolean
  is_muted: boolean
  in_home_view?: boolean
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
  last_edit_timestamp?: number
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
  subscriptions: Subscription[]
  unread_msgs: {
    streams: UnreadStreamEntry[]
  }
  max_message_id: number
}

export type ZulipEvent = { id: number; type: string; op?: string; [key: string]: unknown }

export type Narrow = { operator: string; operand: string | number; negated?: boolean }[]

export type GetMessagesResponse = {
  messages: Message[]
  found_oldest: boolean
  found_newest: boolean
  found_anchor: boolean
}
