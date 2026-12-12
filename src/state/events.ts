import type { Message, RegisterResponse, Subscription, User, ZulipEvent } from '@/zulip/types'
import { matchesNarrow, mergeIds, parseNarrowKey, topicKey } from './narrow'
import { emptySession, type Session } from './store'

/** Builds a fresh session from a /register snapshot. Cached narrows are dropped. */
export function sessionFromSnapshot(snap: RegisterResponse): Session {
  const s = emptySession()
  s.status = 'live'
  for (const u of snap.realm_users) s.users[u.user_id] = u
  for (const sub of snap.subscriptions) s.subscriptions[sub.stream_id] = sub
  for (const entry of snap.unread_msgs.streams) {
    for (const id of entry.unread_message_ids) addUnreadId(s, entry.stream_id, entry.topic, id)
  }
  return s
}

function addUnreadId(s: Session, streamId: number, topic: string, id: number) {
  const byTopic = (s.unread[streamId] ??= {})
  const list = (byTopic[topicKey(topic)] ??= [])
  if (!list.includes(id)) list.push(id)
}

/** Removes ids from the unread index. Returns the removed ids with their location. */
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
      return m !== undefined && matchesNarrow(m, spec)
    })
  }
}

/** Adds a message to the session and to each loaded narrow it belongs to. */
function insertMessage(s: Session, m: Message) {
  s.messages[m.id] = m
  for (const [key, narrow] of Object.entries(s.narrows)) {
    // A narrow that is not loaded through the newest message gets this
    // message when it loads that far.
    if (!narrow.foundNewest) continue
    if (matchesNarrow(m, parseNarrowKey(key))) narrow.ids = mergeIds(narrow.ids, [m.id])
  }
}

/** Applies one server event to a session. Mutates the (immer draft) session. */
export function applyEvent(s: Session, e: ZulipEvent): { realmName?: string } {
  switch (e.type) {
    case 'message': {
      const m = { ...(e.message as Message), flags: (e.flags as string[]) ?? [] }
      insertMessage(s, m)
      if (m.type === 'stream' && m.stream_id !== undefined) {
        touchTopic(s, m.stream_id, m.subject, m.id)
        if (!m.flags.includes('read')) addUnreadId(s, m.stream_id, m.subject, m.id)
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
      // A topic can lose its last message.
      markTopicsStale(s, e.stream_id as number | undefined)
      break
    }

    case 'update_message_flags': {
      if (e.flag !== 'read') break
      const ids = (e.messages as number[]) ?? []
      if (e.op === 'add') {
        for (const id of ids) {
          const m = s.messages[id]
          if (m && !m.flags.includes('read')) m.flags.push('read')
        }
        takeUnread(s, new Set(ids))
      } else if (e.op === 'remove') {
        const details = (e.message_details ?? {}) as Record<string, { type: string; stream_id?: number; topic?: string }>
        for (const id of ids) {
          const m = s.messages[id]
          if (m) m.flags = m.flags.filter((f) => f !== 'read')
          const d = details[String(id)]
          if (d?.type === 'stream' && d.stream_id !== undefined && d.topic !== undefined) {
            addUnreadId(s, d.stream_id, d.topic, id)
          }
        }
      }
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
