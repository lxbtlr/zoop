import { platform } from '@/platform'
import type {
  Message,
  PresenceTimes,
  ReactionType,
  VisibilityPolicy,
  GetMessagesResponse,
  Narrow,
  RegisterResponse,
  ServerSettings,
  User,
  ZulipEvent,
} from './types'

/** An error that the Zulip server returned, or a transport failure. */
export class ZulipError extends Error {
  readonly code: string
  readonly status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'ZulipError'
    this.code = code
    this.status = status
  }
}

type Params = Record<string, string | number | boolean | object | undefined>

/** Normalizes user input such as `chat.zulip.org` to `https://chat.zulip.org`. */
export function normalizeRealmUrl(input: string): string {
  let value = input.trim()
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`
  const url = new URL(value)
  return url.origin
}

function encodeParams(params: Params): URLSearchParams {
  const out = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    // Zulip expects JSON for structured values and for booleans.
    out.set(key, typeof value === 'string' ? value : JSON.stringify(value))
  }
  return out
}

function basicAuth(email: string, apiKey: string): string {
  const bytes = new TextEncoder().encode(`${email}:${apiKey}`)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return `Basic ${btoa(binary)}`
}

async function request<T>(
  realmUrl: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  params: Params = {},
  opts: { auth?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const body = encodeParams(params)
  let url = `${realmUrl}/api/v1${path}`
  const headers: Record<string, string> = {}
  if (opts.auth) headers.Authorization = opts.auth

  let init: RequestInit = { method, headers, signal: opts.signal }
  if (method === 'GET' || method === 'DELETE') {
    const qs = body.toString()
    if (qs) url += `?${qs}`
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    init = { ...init, body: body.toString() }
  }

  let res: Response
  try {
    res = await platform.fetch(url, init)
  } catch (err) {
    if (opts.signal?.aborted) throw err
    throw new ZulipError(`Cannot reach ${realmUrl}: ${String(err)}`, 'NETWORK', 0)
  }

  let data: { result?: string; msg?: string; code?: string } & Record<string, unknown>
  try {
    data = await res.json()
  } catch {
    throw new ZulipError(`Unexpected response from server (HTTP ${res.status})`, 'BAD_RESPONSE', res.status)
  }
  if (!res.ok || data.result !== 'success') {
    throw new ZulipError(data.msg ?? `HTTP ${res.status}`, data.code ?? 'UNKNOWN', res.status)
  }
  return data as T
}

export function getServerSettings(realmUrl: string): Promise<ServerSettings> {
  return request<ServerSettings>(realmUrl, 'GET', '/server_settings')
}

export function fetchApiKey(
  realmUrl: string,
  username: string,
  password: string,
): Promise<{ api_key: string; email: string; user_id: number }> {
  return request(realmUrl, 'POST', '/fetch_api_key', { username, password })
}

/** How long a temporary upload URL is reused. The server's default validity is 60 seconds. */
const TEMPORARY_URL_REUSE_MS = 45_000

/**
 * The path id of an upload (`realm/xx/token/name.png`) from the path of its
 * URL: the original (`/user_uploads/…`), a download (`/user_uploads/download/…`)
 * or a thumbnail (`/user_uploads/thumbnail/…/840x560.webp`). The path stays
 * URL-encoded.
 */
export function uploadPathId(pathname: string): string | null {
  const rest = pathname.match(/^\/user_uploads\/(.+)$/)?.[1]
  if (!rest) return null
  if (rest.startsWith('thumbnail/')) return rest.slice('thumbnail/'.length).replace(/\/[^/]+$/, '')
  if (rest.startsWith('download/')) return rest.slice('download/'.length)
  return rest
}

/** The event queue and local id that let a send's event replace its local echo. */
export type LocalEcho = { queueId: string; localId: string }

const echoParams = (echo: LocalEcho | undefined) => (echo ? { queue_id: echo.queueId, local_id: echo.localId } : {})

export type Credentials = { realmUrl: string; email: string; apiKey: string }

/** Authenticated client for one account on one Zulip server. */
export class ZulipClient {
  readonly realmUrl: string
  private readonly auth: string

  constructor(creds: Credentials) {
    this.realmUrl = creds.realmUrl
    this.auth = basicAuth(creds.email, creds.apiKey)
  }

  private call<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, params?: Params, signal?: AbortSignal) {
    return request<T>(this.realmUrl, method, path, params, { auth: this.auth, signal })
  }

  /** Makes a relative server URL (avatars, uploads, emoji) absolute. */
  resolveUrl(url: string): string {
    return new URL(url, this.realmUrl).toString()
  }

  getOwnUser(): Promise<User & { result: string }> {
    return this.call('GET', '/users/me')
  }

  /** Registers an event queue. `featureLevel` gates newer event types. */
  register(featureLevel: number): Promise<RegisterResponse> {
    const fetchTypes = [
      'realm',
      'realm_user',
      'realm_emoji',
      'subscription',
      'message',
      'update_message_flags',
      'recent_private_conversations',
      'user_topic',
      'starred_messages',
      'presence',
      'user_status',
      'user_settings',
      'realm_user_groups',
      'default_streams',
    ]
    const eventTypes = [
      'message',
      'update_message',
      'delete_message',
      'update_message_flags',
      'subscription',
      'stream',
      'realm_user',
      'realm',
      'realm_emoji',
      'reaction',
      'submessage',
      'user_topic',
      'presence',
      'user_status',
      'typing',
      'user_settings',
      'user_group',
      'default_streams',
    ]
    if (featureLevel >= 389) {
      fetchTypes.push('channel_folders')
      eventTypes.push('channel_folder')
    }
    return this.call('POST', '/register', {
      apply_markdown: true,
      client_gravatar: false,
      slim_presence: true,
      include_subscribers: false,
      fetch_event_types: fetchTypes,
      event_types: eventTypes,
      client_capabilities: {
        notification_settings_null: true,
        bulk_message_deletion: true,
        user_avatar_url_field_optional: false,
        stream_typing_notifications: true,
        // Presence events in the same format as `presences`. Feature level 419.
        ...(featureLevel >= 419 ? { simplified_presence_events: true } : {}),
      },
    })
  }

  getEvents(queueId: string, lastEventId: number, signal: AbortSignal): Promise<{ events: ZulipEvent[] }> {
    return this.call('GET', '/events', { queue_id: queueId, last_event_id: lastEventId }, signal)
  }

  deleteQueue(queueId: string): Promise<unknown> {
    return this.call('DELETE', '/events', { queue_id: queueId })
  }

  getMessages(args: {
    narrow: Narrow
    anchor: number | 'newest' | 'oldest' | 'first_unread'
    numBefore: number
    numAfter: number
  }): Promise<GetMessagesResponse> {
    return this.call('GET', '/messages', {
      narrow: args.narrow,
      anchor: String(args.anchor),
      num_before: args.numBefore,
      num_after: args.numAfter,
      apply_markdown: true,
      client_gravatar: false,
    })
  }

  /** Changes the user's settings, such as notification options. */
  updateSettings(settings: Record<string, string | number | boolean>): Promise<unknown> {
    return this.call('PATCH', '/settings', settings)
  }

  /** User ids of a stream's subscribers. */
  getStreamMembers(streamId: number): Promise<{ subscribers: number[] }> {
    return this.call('GET', `/streams/${streamId}/members`)
  }

  /**
   * Changes a channel's settings. A group setting takes `{ new, old }`: the
   * server refuses the change when `old` is not the current value.
   */
  updateStream(streamId: number, params: Params): Promise<unknown> {
    return this.call('PATCH', `/streams/${streamId}`, params)
  }

  /** Archives a channel. */
  archiveStream(streamId: number): Promise<unknown> {
    return this.call('DELETE', `/streams/${streamId}`)
  }

  /** Subscribes users to an existing channel, by the channel's name. */
  subscribeUsers(channelName: string, userIds: number[]): Promise<unknown> {
    return this.call('POST', '/users/me/subscriptions', { subscriptions: [{ name: channelName }], principals: userIds })
  }

  /** Unsubscribes users from a channel, by the channel's name. */
  unsubscribeUsers(channelName: string, userIds: number[]): Promise<unknown> {
    return this.call('DELETE', '/users/me/subscriptions', { subscriptions: [channelName], principals: userIds })
  }

  /** All topics in a stream, most recent first. */
  getStreamTopics(streamId: number): Promise<{ topics: { name: string; max_id: number }[] }> {
    return this.call('GET', `/users/me/${streamId}/topics`)
  }

  /**
   * Sends a message to a channel topic. With `echo`, the server's message
   * event for it carries `local_message_id`, which replaces a local echo.
   */
  /** Specific messages by id. `message_ids` exists from feature level 300. */
  getMessagesByIds(ids: number[]): Promise<{ messages: Message[] }> {
    return this.call('GET', '/messages', { message_ids: ids, apply_markdown: true, client_gravatar: false })
  }

  /** One message by id, for servers without `message_ids`. */
  getMessage(id: number): Promise<{ message: Message }> {
    return this.call('GET', `/messages/${id}`, { apply_markdown: true })
  }

  sendStreamMessage(streamId: number, topic: string, content: string, echo?: LocalEcho): Promise<{ id: number }> {
    return this.call('POST', '/messages', { type: 'stream', to: streamId, topic, content, ...echoParams(echo) })
  }

  /** Sends a direct message. `direct` replaced `private` at feature level 174. */
  sendDirectMessage(userIds: number[], content: string, featureLevel: number, echo?: LocalEcho): Promise<{ id: number }> {
    return this.call('POST', '/messages', {
      type: featureLevel >= 174 ? 'direct' : 'private',
      to: userIds,
      content,
      ...echoParams(echo),
    })
  }

  /** Uploads a file. Returns its server URL (relative) and stored file name. */
  async uploadFile(file: File): Promise<{ url: string; filename: string }> {
    const body = new FormData()
    body.append('file', file, file.name)
    let res: Response
    try {
      // The browser sets the multipart Content-Type with its boundary.
      res = await platform.fetch(`${this.realmUrl}/api/v1/user_uploads`, {
        method: 'POST',
        headers: { Authorization: this.auth },
        body,
      })
    } catch (err) {
      throw new ZulipError(`Upload failed: ${String(err)}`, 'NETWORK', 0)
    }
    const data = (await res.json().catch(() => ({}))) as { result?: string; msg?: string; url?: string; uri?: string; filename?: string }
    if (!res.ok || data.result !== 'success') throw new ZulipError(data.msg ?? `HTTP ${res.status}`, 'UPLOAD', res.status)
    // `uri` is the name of `url` before feature level 272.
    return { url: (data.url ?? data.uri)!, filename: data.filename ?? file.name }
  }

  /** Fetches a public JSON file from the server, such as the emoji table. */
  async getJson<T>(url: string): Promise<T> {
    // No credentials: the file is public, and an Authorization header makes a
    // browser send a CORS preflight that static file servers may not answer.
    const res = await platform.fetch(url)
    if (!res.ok) throw new ZulipError(`HTTP ${res.status}`, 'FETCH', res.status)
    return (await res.json()) as T
  }

  private readonly uploadUrls = new Map<string, Promise<string>>()

  /**
   * A URL that an <img> can load for an uploaded file. Results are cached.
   *
   * The desktop app fetches the file with this account's credentials and
   * returns a blob URL. A browser cannot: the server sends uploads without
   * CORS headers. There, the API gives a temporary URL that needs no
   * credentials. It always names the original file, so a thumbnail shows as
   * the original, scaled.
   */
  loadAuthenticated(url: string): Promise<string> {
    let pending = this.uploadUrls.get(url)
    if (!pending) {
      pending = platform.kind === 'web' ? this.temporaryUploadUrl(url) : this.uploadBlobUrl(url)
      pending.catch(() => this.uploadUrls.delete(url))
      this.uploadUrls.set(url, pending)
      // Temporary URLs expire, by default after 60 seconds.
      if (platform.kind === 'web') setTimeout(() => this.uploadUrls.delete(url), TEMPORARY_URL_REUSE_MS)
    }
    return pending
  }

  private async uploadBlobUrl(url: string): Promise<string> {
    const res = await platform.fetch(url, { headers: { Authorization: this.auth } })
    if (!res.ok) throw new ZulipError(`HTTP ${res.status}`, 'FETCH', res.status)
    return URL.createObjectURL(await res.blob())
  }

  private async temporaryUploadUrl(url: string): Promise<string> {
    const pathId = uploadPathId(new URL(url).pathname)
    if (!pathId) throw new ZulipError(`Not an upload: ${url}`, 'FETCH', 0)
    const res = await this.call<{ url: string }>('GET', `/user_uploads/${pathId}`)
    return this.resolveUrl(res.url)
  }

  /** Adds data to a widget message: a vote, a new option, a new task, a strike. */
  sendWidgetEvent(messageId: number, data: object): Promise<unknown> {
    return this.call('POST', '/submessage', { message_id: messageId, msg_type: 'widget', content: JSON.stringify(data) })
  }

  addReaction(messageId: number, emoji: { name: string; code: string; type: ReactionType }): Promise<unknown> {
    return this.call('POST', `/messages/${messageId}/reactions`, {
      emoji_name: emoji.name,
      emoji_code: emoji.code,
      reaction_type: emoji.type,
    })
  }

  removeReaction(messageId: number, emoji: { name: string; code: string; type: ReactionType }): Promise<unknown> {
    return this.call('DELETE', `/messages/${messageId}/reactions`, {
      emoji_name: emoji.name,
      emoji_code: emoji.code,
      reaction_type: emoji.type,
    })
  }

  /** The Markdown source of a message. `raw_content` is the field before feature level 120. */
  async getRawContent(messageId: number): Promise<string> {
    const res = await this.call<{ message?: { content: string }; raw_content?: string }>(
      'GET',
      `/messages/${messageId}`,
      { apply_markdown: false },
    )
    return res.message?.content ?? res.raw_content ?? ''
  }

  editContent(messageId: number, content: string): Promise<unknown> {
    return this.call('PATCH', `/messages/${messageId}`, { content })
  }

  /**
   * Renames or moves the messages of a topic, starting from `messageId`.
   * Without `notify`, the server's defaults decide the automated notices.
   */
  moveMessages(
    messageId: number,
    to: { topic?: string; streamId?: number },
    propagateMode: 'change_one' | 'change_later' | 'change_all',
    notify?: { oldThread: boolean; newThread: boolean },
  ): Promise<unknown> {
    return this.call('PATCH', `/messages/${messageId}`, {
      topic: to.topic,
      stream_id: to.streamId,
      propagate_mode: propagateMode,
      send_notification_to_old_thread: notify?.oldThread,
      send_notification_to_new_thread: notify?.newThread,
    })
  }

  deleteMessage(messageId: number): Promise<unknown> {
    return this.call('DELETE', `/messages/${messageId}`)
  }

  setFlag(messageIds: number[], flag: 'read' | 'starred', op: 'add' | 'remove'): Promise<unknown> {
    return this.call('POST', '/messages/flags', { messages: messageIds, op, flag })
  }

  /** Sets mute or follow for a topic. Feature level 170. */
  setTopicVisibility(streamId: number, topic: string, policy: VisibilityPolicy): Promise<unknown> {
    return this.call('POST', '/user_topics', { stream_id: streamId, topic, visibility_policy: policy })
  }

  /** Changes one of the user's settings for a channel, such as `is_muted` or `pin_to_top`. */
  setSubscriptionProperty(streamId: number, property: string, value: unknown): Promise<unknown> {
    return this.call('POST', '/users/me/subscriptions/properties', {
      subscription_data: [{ stream_id: streamId, property, value }],
    })
  }

  /**
   * Reports this client's presence and returns other users' presence. With
   * `lastUpdateId` (feature level 263) the response holds only changes.
   */
  updatePresence(args: {
    status: 'active' | 'idle'
    newUserInput: boolean
    lastUpdateId?: number
  }): Promise<{ presences?: Record<string, PresenceTimes>; presence_last_update_id?: number; server_timestamp?: number }> {
    return this.call('POST', '/users/me/presence', {
      status: args.status,
      new_user_input: args.newUserInput,
      ping_only: false,
      ...(args.lastUpdateId !== undefined ? { last_update_id: args.lastUpdateId } : { slim_presence: true }),
    })
  }

  /**
   * Changes the user's status. Only the fields given change. An empty
   * `status_text` clears the text; an empty `emoji_name` clears the emoji.
   */
  setStatus(fields: { status_text?: string; emoji_name?: string; emoji_code?: string; reaction_type?: string }): Promise<unknown> {
    return this.call('POST', '/users/me/status', fields)
  }

  /** Starts or stops the typing indicator in a conversation. */
  setTyping(op: 'start' | 'stop', to: { userIds: number[] } | { streamId: number; topic: string }, featureLevel: number): Promise<unknown> {
    if ('userIds' in to) return this.call('POST', '/typing', { op, type: 'direct', to: to.userIds })
    // `stream_id` and `topic` arrived at feature level 215.
    if (featureLevel < 215) return Promise.resolve()
    return this.call('POST', '/typing', { op, type: 'stream', stream_id: to.streamId, topic: to.topic })
  }

  markRead(messageIds: number[]): Promise<unknown> {
    return this.call('POST', '/messages/flags', { messages: messageIds, op: 'add', flag: 'read' })
  }
}
