import type {
  ChannelFolder,
  Message,
  Reaction,
  RealmEmoji,
  RegisterResponse,
  Subscription,
  User,
  VisibilityPolicy,
  ZulipEvent,
} from '@/zulip/types'
import { dmKey, dmParticipants, isMention, matchesNarrow, mergeIds, parseNarrowKey, topicKey } from './narrow'
import { emptySession, type Session } from './store'

/** Builds a fresh session from a /register snapshot. Cached narrows are dropped. */
export function sessionFromSnapshot(snap: RegisterResponse, featureLevel: number): Session {
  const s = emptySession()
  s.status = 'live'
  s.userId = snap.user_id
  s.featureLevel = featureLevel
  for (const u of snap.realm_users) s.users[u.user_id] = u
  for (const u of snap.cross_realm_bots ?? []) s.users[u.user_id] = u
  for (const sub of snap.subscriptions) s.subscriptions[sub.stream_id] = sub
  s.folders = snap.channel_folders ?? []
  s.realmEmoji = snap.realm_emoji ?? {}
  s.emojiDataUrl = snap.server_emoji_data_url ?? null
  s.realm = {
    allowEditing: snap.realm_allow_message_editing ?? true,
    editLimitSeconds: snap.realm_message_content_edit_limit_seconds ?? null,
    deleteLimitSeconds: snap.realm_message_content_delete_limit_seconds ?? null,
  }
  for (const t of snap.user_topics ?? []) setTopicPolicy(s, t.stream_id, t.topic_name, t.visibility_policy)

  for (const entry of snap.unread_msgs.streams) {
    noteTopicName(s, entry.stream_id, entry.topic)
    for (const id of entry.unread_message_ids) addUnreadId(s, entry.stream_id, entry.topic, id)
  }
  s.unreadMentions = [...(snap.unread_msgs.mentions ?? [])]
  s.starred = [...(snap.starred_messages ?? [])]
  for (const pm of snap.unread_msgs.pms ?? []) {
    // `sender_id` is the name of `other_user_id` before feature level 119.
    const other = pm.other_user_id ?? pm.sender_id
    if (other === undefined) continue
    const key = dmKey(other === s.userId ? [] : [other])
    for (const id of pm.unread_message_ids) addUnreadDm(s, key, id)
  }
  for (const group of snap.unread_msgs.huddles ?? []) {
    const others = group.user_ids_string.split(',').map(Number).filter((id) => id !== s.userId)
    for (const id of group.unread_message_ids) addUnreadDm(s, dmKey(others), id)
  }
  for (const conv of snap.recent_private_conversations ?? []) {
    const userIds = conv.user_ids.filter((id) => id !== s.userId)
    s.dms[dmKey(userIds)] = { userIds: [...userIds].sort((a, b) => a - b), maxId: conv.max_message_id }
  }
  return s
}

/** Remembers the display name of a topic. */
export function noteTopicName(s: Session, streamId: number, topic: string) {
  const names = (s.topicNames[streamId] ??= {})
  names[topicKey(topic)] ??= topic
}

function setTopicPolicy(s: Session, streamId: number, topic: string, policy: VisibilityPolicy) {
  noteTopicName(s, streamId, topic)
  const byTopic = (s.userTopics[streamId] ??= {})
  if (policy === 0) delete byTopic[topicKey(topic)]
  else byTopic[topicKey(topic)] = policy
}

const sameEmoji = (a: Reaction, b: Reaction) => a.reaction_type === b.reaction_type && a.emoji_code === b.emoji_code

function addUnreadId(s: Session, streamId: number, topic: string, id: number) {
  const byTopic = (s.unread[streamId] ??= {})
  const list = (byTopic[topicKey(topic)] ??= [])
  if (!list.includes(id)) list.push(id)
}

function addUnreadDm(s: Session, key: string, id: number) {
  const list = (s.unreadDm[key] ??= [])
  if (!list.includes(id)) list.push(id)
}

/** Removes ids from the stream and DM unread indexes. Returns the removed stream entries. */
function takeUnread(s: Session, ids: Set<number>): { id: number; streamId: number }[] {
  const taken: { id: number; streamId: number }[] = []
  for (const [streamId, byTopic] of Object.entries(s.unread)) {
    for (const [key, list] of Object.entries(byTopic)) {
      if (!list.some((id) => ids.has(id))) continue
      for (const id of list) if (ids.has(id)) taken.push({ id, streamId: Number(streamId) })
      const rest = list.filter((id) => !ids.has(id))
      if (rest.length) byTopic[key] = rest
      else delete byTopic[key]
    }
  }
  for (const [key, list] of Object.entries(s.unreadDm)) {
    if (!list.some((id) => ids.has(id))) continue
    const rest = list.filter((id) => !ids.has(id))
    if (rest.length) s.unreadDm[key] = rest
    else delete s.unreadDm[key]
  }
  return taken
}

/** Records new activity in a stream's topic list, if that list is loaded. */
function touchTopic(s: Session, streamId: number, name: string, id: number) {
  const topics = s.topics[streamId]
  if (!topics) return
  const key = topicKey(name)
  const index = topics.list.findIndex((t) => topicKey(t.name) === key)
  if (index >= 0) {
    if (topics.list[index].maxId >= id) return
    const [t] = topics.list.splice(index, 1)
    t.maxId = id
    topics.list.unshift(t)
  } else {
    topics.list.unshift({ name, maxId: id })
  }
}

function markTopicsStale(s: Session, streamId: number | undefined) {
  if (streamId !== undefined && s.topics[streamId]) s.topics[streamId].stale = true
}

/** Drops ids from cached narrows where the message no longer matches. */
function refilterNarrows(s: Session) {
  for (const [key, narrow] of Object.entries(s.narrows)) {
    const spec = parseNarrowKey(key)
    narrow.ids = narrow.ids.filter((id) => {
      const m = s.messages[id]
      return m !== undefined && matchesNarrow(m, spec, s.userId)
    })
  }
}

/** Adds or drops these messages in a loaded feed after their flags changed. */
function refreshFeed(s: Session, key: string, ids: number[]) {
  const narrow = s.narrows[key]
  if (!narrow) return
  const spec = parseNarrowKey(key)
  const keep = new Set(narrow.ids)
  for (const id of ids) {
    const m = s.messages[id]
    if (m && matchesNarrow(m, spec, s.userId)) keep.add(id)
    else keep.delete(id)
  }
  narrow.ids = [...keep].sort((a, b) => a - b)
}

/** Adds a message to the session and to each loaded narrow it belongs to. */
function insertMessage(s: Session, m: Message) {
  s.messages[m.id] = m
  for (const [key, narrow] of Object.entries(s.narrows)) {
    // A narrow that is not loaded through the newest message gets this
    // message when it loads that far.
    if (!narrow.foundNewest) continue
    if (matchesNarrow(m, parseNarrowKey(key), s.userId)) narrow.ids = mergeIds(narrow.ids, [m.id])
  }
}

/** Applies one server event to a session. Mutates the (immer draft) session. */
export function applyEvent(s: Session, e: ZulipEvent): { realmName?: string } {
  switch (e.type) {
    case 'message': {
      const m = { ...(e.message as Message), flags: (e.flags as string[]) ?? [] }
      m.reactions ??= []
      insertMessage(s, m)
      const unread = !m.flags.includes('read')
      if (unread && isMention(m) && !s.unreadMentions.includes(m.id)) s.unreadMentions.push(m.id)
      if (m.type === 'stream' && m.stream_id !== undefined) {
        noteTopicName(s, m.stream_id, m.subject)
        touchTopic(s, m.stream_id, m.subject, m.id)
        if (unread) addUnreadId(s, m.stream_id, m.subject, m.id)
      } else if (m.type === 'private') {
        const userIds = dmParticipants(m, s.userId)
        const key = dmKey(userIds)
        const conv = (s.dms[key] ??= { userIds, maxId: 0 })
        conv.maxId = Math.max(conv.maxId, m.id)
        if (unread) addUnreadDm(s, key, m.id)
      }
      break
    }

    case 'update_message': {
      const id = e.message_id as number | undefined
      if (id !== undefined && s.messages[id] && typeof e.rendered_content === 'string') {
        s.messages[id].content = e.rendered_content
        s.messages[id].last_edit_timestamp = e.edit_timestamp as number
      }
      const ids = (e.message_ids as number[] | undefined) ?? []
      const newTopic = e.subject as string | undefined
      const newStream = e.new_stream_id as number | undefined
      if (newTopic === undefined && newStream === undefined) break

      const origStream = e.stream_id as number | undefined
      if (newTopic !== undefined) noteTopicName(s, newStream ?? origStream ?? 0, newTopic)
      for (const mid of ids) {
        const m = s.messages[mid]
        if (!m) continue
        if (newTopic !== undefined) m.subject = newTopic
        if (newStream !== undefined) m.stream_id = newStream
      }
      // Move unread entries to the new location.
      const moved = takeUnread(s, new Set(ids))
      const targetTopic = newTopic ?? (e.orig_subject as string)
      for (const { id: mid, streamId } of moved) addUnreadId(s, newStream ?? streamId, targetTopic, mid)

      refilterNarrows(s)
      markTopicsStale(s, origStream)
      markTopicsStale(s, newStream)
      break
    }

    case 'delete_message': {
      const ids = new Set<number>(
        (e.message_ids as number[] | undefined) ?? (e.message_id !== undefined ? [e.message_id as number] : []),
      )
      for (const id of ids) delete s.messages[id]
      for (const narrow of Object.values(s.narrows)) narrow.ids = narrow.ids.filter((id) => !ids.has(id))
      takeUnread(s, ids)
      s.unreadMentions = s.unreadMentions.filter((id) => !ids.has(id))
      s.starred = s.starred.filter((id) => !ids.has(id))
      // A topic can lose its last message.
      markTopicsStale(s, e.stream_id as number | undefined)
      break
    }

    case 'update_message_flags': {
      const flag = e.flag as string
      const ids = (e.messages as number[]) ?? []
      for (const id of ids) {
        const m = s.messages[id]
        if (!m) continue
        if (e.op === 'add' && !m.flags.includes(flag)) m.flags.push(flag)
        if (e.op === 'remove') m.flags = m.flags.filter((f) => f !== flag)
      }
      if (flag === 'starred') {
        const set = new Set(s.starred)
        for (const id of ids) {
          if (e.op === 'add') set.add(id)
          else set.delete(id)
        }
        s.starred = [...set]
        refreshFeed(s, 'feed:starred', ids)
      }
      if (flag !== 'read') break
      if (e.op === 'add') {
        const read = new Set(ids)
        s.unreadMentions = s.unreadMentions.filter((id) => !read.has(id))
        takeUnread(s, new Set(ids))
      } else if (e.op === 'remove') {
        type Detail = { type: string; stream_id?: number; topic?: string; user_ids?: number[] }
        const details = (e.message_details ?? {}) as Record<string, Detail>
        for (const id of ids) {
          const d = details[String(id)]
          const m = s.messages[id]
          if (m && isMention(m) && !s.unreadMentions.includes(id)) s.unreadMentions.push(id)
          if (d?.type === 'stream' && d.stream_id !== undefined && d.topic !== undefined) {
            addUnreadId(s, d.stream_id, d.topic, id)
          } else if (d?.type === 'private' && d.user_ids) {
            addUnreadDm(s, dmKey(d.user_ids.filter((u) => u !== s.userId)), id)
          }
        }
      }
      break
    }

    case 'reaction': {
      const m = s.messages[e.message_id as number]
      if (!m) break
      const r: Reaction = {
        emoji_name: e.emoji_name as string,
        emoji_code: e.emoji_code as string,
        reaction_type: e.reaction_type as Reaction['reaction_type'],
        user_id: e.user_id as number,
      }
      if (e.op === 'add') {
        if (!m.reactions.some((x) => sameEmoji(x, r) && x.user_id === r.user_id)) m.reactions.push(r)
      } else if (e.op === 'remove') {
        m.reactions = m.reactions.filter((x) => !(sameEmoji(x, r) && x.user_id === r.user_id))
      }
      break
    }

    case 'user_topic': {
      setTopicPolicy(s, e.stream_id as number, e.topic_name as string, e.visibility_policy as VisibilityPolicy)
      break
    }

    case 'subscription': {
      if (e.op === 'add') {
        for (const sub of e.subscriptions as Subscription[]) s.subscriptions[sub.stream_id] = sub
      } else if (e.op === 'remove') {
        for (const sub of e.subscriptions as { stream_id: number }[]) {
          delete s.subscriptions[sub.stream_id]
          delete s.unread[sub.stream_id]
        }
      } else if (e.op === 'update') {
        const sub = s.subscriptions[e.stream_id as number]
        if (sub) (sub as Record<string, unknown>)[e.property as string] = e.value
      }
      break
    }

    case 'stream': {
      if (e.op === 'update') {
        const sub = s.subscriptions[e.stream_id as number]
        if (sub) (sub as Record<string, unknown>)[e.property as string] = e.value
      } else if (e.op === 'delete') {
        for (const st of e.streams as { stream_id: number }[]) delete s.subscriptions[st.stream_id]
      }
      break
    }

    case 'channel_folder': {
      if (e.op === 'add') {
        // The folder object is nested or flat; the docs do not say which.
        const folder = (e.channel_folder ?? e) as ChannelFolder
        if (!s.folders.some((f) => f.id === folder.id)) s.folders.push(folder)
      } else if (e.op === 'update') {
        const folder = s.folders.find((f) => f.id === e.channel_folder_id)
        if (folder) Object.assign(folder, e.data as Partial<ChannelFolder>)
      } else if (e.op === 'reorder') {
        const order = e.order as number[]
        for (const f of s.folders) f.order = order.indexOf(f.id)
      }
      break
    }

    case 'realm_emoji': {
      if (e.op === 'update') s.realmEmoji = e.realm_emoji as Record<string, RealmEmoji>
      break
    }

    case 'realm_user': {
      const person = e.person as Partial<User> & { user_id: number }
      if (e.op === 'add') s.users[person.user_id] = person as User
      else if (e.op === 'update' && s.users[person.user_id]) Object.assign(s.users[person.user_id], person)
      else if (e.op === 'remove' && s.users[person.user_id]) s.users[person.user_id].is_active = false
      break
    }

    case 'realm': {
      if (e.op === 'update' && e.property === 'name') return { realmName: e.value as string }
      break
    }
  }
  return {}
}
