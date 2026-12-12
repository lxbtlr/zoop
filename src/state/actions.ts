import { ZulipClient } from '@/zulip/client'
import { EventQueue } from '@/zulip/event-queue'
import { applyEvent, sessionFromSnapshot } from './events'
import { matchesNarrow, mergeIds, narrowKey, type NarrowSpec, toApiNarrow, topicKey } from './narrow'
import { loadPersisted, secrets, startPersisting } from './persist'
import { emptyPrefs, emptySession, setApp, useApp, type Account, type AppState, type TopicPrefs } from './store'

const PAGE_SIZE = 50

type Connection = { client: ZulipClient; queue: EventQueue }
const connections = new Map<string, Connection>()

export function clientFor(accountId: string): ZulipClient | undefined {
  return connections.get(accountId)?.client
}

export const accountIdOf = (realmUrl: string, email: string) => `${email}@@${realmUrl}`

// --- Startup -----------------------------------------------------------------

let booted = false

export async function boot(): Promise<void> {
  if (booted) return
  booted = true
  const saved = await loadPersisted()
  setApp((s) => {
    s.accounts = saved.accounts ?? []
    s.activeAccountId = saved.activeAccountId ?? s.accounts[0]?.id ?? null
    s.activeStream = saved.activeStream ?? {}
    s.topicPrefs = saved.topicPrefs ?? {}
    s.leftSidebarOpen = saved.leftSidebarOpen ?? true
    s.rightSidebarOpen = saved.rightSidebarOpen ?? false
    s.hydrated = true
  })
  startPersisting()

  await Promise.all(
    useApp.getState().accounts.map(async (account) => {
      const apiKey = await secrets.get(account.id).catch(() => null)
      if (apiKey) connect(account, apiKey)
      else
        setApp((s) => {
          s.sessions[account.id] = { ...emptySession(), status: 'signed-out', error: 'No saved credentials.' }
        })
    }),
  )
}

// --- Connections ---------------------------------------------------------------

function connect(account: Account, apiKey: string): void {
  connections.get(account.id)?.queue.stop()
  const client = new ZulipClient({ realmUrl: account.realmUrl, email: account.email, apiKey })

  setApp((s) => {
    s.sessions[account.id] = emptySession()
  })

  const queue = new EventQueue(client, {
    onRegister: (snap) => {
      setApp((s) => {
        s.sessions[account.id] = sessionFromSnapshot(snap)
        const acct = s.accounts.find((a) => a.id === account.id)
        if (acct) {
          acct.realmName = snap.realm_name
          acct.realmIcon = snap.realm_icon_url ? client.resolveUrl(snap.realm_icon_url) : null
        }
        if (s.activeStream[account.id] == null) s.activeStream[account.id] = defaultStream(snap.subscriptions)
      })
    },
    onEvents: (events) => {
      setApp((s) => {
        const session = s.sessions[account.id]
        if (!session) return
        for (const e of events) {
          const { realmName } = applyEvent(session, e)
          if (realmName) {
            const acct = s.accounts.find((a) => a.id === account.id)
            if (acct) acct.realmName = realmName
          }
        }
      })
    },
    onStatus: (status, error) => {
      setApp((s) => {
        const session = s.sessions[account.id]
        if (!session) return
        session.status = status
        session.error = error
      })
    },
  })

  connections.set(account.id, { client, queue })
  queue.start()
}

function defaultStream(subs: { stream_id: number; pin_to_top: boolean; name: string }[]): number | null {
  const sorted = [...subs].sort(
    (a, b) => Number(b.pin_to_top) - Number(a.pin_to_top) || a.name.localeCompare(b.name),
  )
  return sorted[0]?.stream_id ?? null
}

// --- Accounts ------------------------------------------------------------------

export async function addAccount(input: {
  realmUrl: string
  email: string
  apiKey: string
  userId: number
  realmName: string
  realmIcon: string | null
}): Promise<void> {
  const id = accountIdOf(input.realmUrl, input.email)
  await secrets.set(id, input.apiKey)
  const account: Account = {
    id,
    realmUrl: input.realmUrl,
    email: input.email,
    userId: input.userId,
    realmName: input.realmName,
    realmIcon: input.realmIcon,
  }
  setApp((s) => {
    const existing = s.accounts.findIndex((a) => a.id === id)
    if (existing >= 0) s.accounts[existing] = account
    else s.accounts.push(account)
    s.activeAccountId = id
    s.addingAccount = false
  })
  connect(account, input.apiKey)
}

export async function signOut(accountId: string): Promise<void> {
  connections.get(accountId)?.queue.stop()
  connections.delete(accountId)
  await secrets.delete(accountId).catch(() => {})
  setApp((s) => {
    s.accounts = s.accounts.filter((a) => a.id !== accountId)
    delete s.sessions[accountId]
    delete s.activeStream[accountId]
    delete s.topicPrefs[accountId]
    delete s.focusedTopic[accountId]
    delete s.draftOpen[accountId]
    if (s.activeAccountId === accountId) s.activeAccountId = s.accounts[0]?.id ?? null
  })
}

export function switchAccount(accountId: string): void {
  setApp((s) => {
    s.activeAccountId = accountId
    s.addingAccount = false
  })
}

// --- Messages ------------------------------------------------------------------

/** Loads the newest page of a narrow. Does nothing if the narrow is loaded. */
export async function ensureNarrow(accountId: string, spec: NarrowSpec): Promise<void> {
  const key = narrowKey(spec)
  const client = clientFor(accountId)
  const session = useApp.getState().sessions[accountId]
  if (!client || session?.status !== 'live' || session.narrows[key]) return

  setApp((s) => {
    s.sessions[accountId].narrows[key] = { ids: [], foundOldest: false, foundNewest: false, loading: true }
  })
  try {
    const res = await client.getMessages({ narrow: toApiNarrow(spec), anchor: 'newest', numBefore: PAGE_SIZE, numAfter: 0 })
    setApp((s) => {
      const session = s.sessions[accountId]
      const narrow = session?.narrows[key]
      if (!narrow) return // The session re-registered during the request.
      for (const m of res.messages) session.messages[m.id] = m
      // Events that arrived during the request are in `messages` but not in
      // this narrow, because the narrow was not at the newest message yet.
      const newest = res.messages.at(-1)?.id ?? 0
      const late = Object.values(session.messages)
        .filter((m) => m.id > newest && matchesNarrow(m, spec))
        .map((m) => m.id)
      narrow.ids = mergeIds(res.messages.map((m) => m.id), late)
      narrow.foundOldest = res.found_oldest
      narrow.foundNewest = true
      narrow.loading = false
    })
  } catch (err) {
    setApp((s) => {
      const narrow = s.sessions[accountId]?.narrows[key]
      if (!narrow) return
      narrow.loading = false
      narrow.error = err instanceof Error ? err.message : String(err)
    })
  }
}

export async function loadOlder(accountId: string, spec: NarrowSpec): Promise<void> {
  const key = narrowKey(spec)
  const client = clientFor(accountId)
  const narrow = useApp.getState().sessions[accountId]?.narrows[key]
  if (!client || !narrow || narrow.loading || narrow.foundOldest || narrow.ids.length === 0) return

  const anchor = narrow.ids[0]
  setApp((s) => {
    s.sessions[accountId].narrows[key].loading = true
  })
  try {
    const res = await client.getMessages({ narrow: toApiNarrow(spec), anchor, numBefore: PAGE_SIZE, numAfter: 0 })
    setApp((s) => {
      const session = s.sessions[accountId]
      const n = session?.narrows[key]
      if (!n) return
      for (const m of res.messages) session.messages[m.id] = m
      n.ids = mergeIds(n.ids, res.messages.map((m) => m.id))
      n.foundOldest = res.found_oldest
      n.loading = false
    })
  } catch (err) {
    setApp((s) => {
      const n = s.sessions[accountId]?.narrows[key]
      if (!n) return
      n.loading = false
      n.error = err instanceof Error ? err.message : String(err)
    })
  }
}

export async function sendStreamMessage(accountId: string, streamId: number, topic: string, content: string) {
  const client = clientFor(accountId)
  if (!client) throw new Error('Not connected')
  await client.sendStreamMessage(streamId, topic, content)
}

const pendingRead = new Set<number>()

/** Marks the unread messages of a loaded narrow as read. */
export function markNarrowRead(accountId: string, spec: NarrowSpec): void {
  const client = clientFor(accountId)
  const session = useApp.getState().sessions[accountId]
  const narrow = session?.narrows[narrowKey(spec)]
  if (!client || !session || !narrow) return

  const byTopic = session.unread[spec.streamId] ?? {}
  const unread = new Set(
    spec.topic === undefined ? Object.values(byTopic).flat() : (byTopic[topicKey(spec.topic)] ?? []),
  )
  const ids = narrow.ids.filter((id) => unread.has(id) && !pendingRead.has(id))
  if (ids.length === 0) return

  for (const id of ids) pendingRead.add(id)
  // The server sends an update_message_flags event that clears the unread state.
  client
    .markRead(ids)
    .catch(() => {})
    .finally(() => ids.forEach((id) => pendingRead.delete(id)))
}

// --- Topics --------------------------------------------------------------------

/** Loads the topic list of a stream, if it is missing or stale. */
export async function ensureTopics(accountId: string, streamId: number): Promise<void> {
  const client = clientFor(accountId)
  const session = useApp.getState().sessions[accountId]
  const current = session?.topics[streamId]
  if (!client || session?.status !== 'live' || current?.loading || (current && !current.stale)) return

  setApp((s) => {
    const sess = s.sessions[accountId]
    sess.topics[streamId] = { list: sess.topics[streamId]?.list ?? [], loading: true, stale: false }
  })
  try {
    const { topics } = await client.getStreamTopics(streamId)
    setApp((s) => {
      const t = s.sessions[accountId]?.topics[streamId]
      if (!t) return
      // Events that arrived during the request can be newer than the response.
      const fetched = new Map(topics.map((x) => [topicKey(x.name), { name: x.name, maxId: x.max_id }]))
      for (const local of t.list) {
        const remote = fetched.get(topicKey(local.name))
        if (!remote || remote.maxId < local.maxId) fetched.set(topicKey(local.name), local)
      }
      t.list = [...fetched.values()].sort((a, b) => b.maxId - a.maxId)
      t.loading = false
    })
  } catch {
    setApp((s) => {
      const t = s.sessions[accountId]?.topics[streamId]
      if (t) t.loading = false
    })
  }
}

export function selectStream(accountId: string, streamId: number): void {
  setApp((s) => {
    if (s.activeStream[accountId] === streamId) return
    s.activeStream[accountId] = streamId
    s.focusedTopic[accountId] = null
    s.draftOpen[accountId] = false
  })
}

/** Moves the channel selection by `delta` places in sidebar order. */
export function moveStreamSelection(accountId: string, orderedIds: number[], delta: number): void {
  if (orderedIds.length === 0) return
  const current = orderedIds.indexOf(useApp.getState().activeStream[accountId] ?? -1)
  const next = Math.max(0, Math.min(orderedIds.length - 1, current + delta))
  selectStream(accountId, orderedIds[next])
}

/** Applies `fn` to the topic prefs of the active stream. */
function updatePrefs(accountId: string, fn: (p: TopicPrefs, s: AppState) => void): void {
  setApp((s) => {
    const streamId = s.activeStream[accountId]
    if (streamId == null) return
    const byStream = (s.topicPrefs[accountId] ??= {})
    fn((byStream[streamId] ??= emptyPrefs()), s)
  })
}

const without = (list: string[], key: string) => list.filter((k) => k !== key)

export function pinTopic(accountId: string, key: string, index?: number): void {
  updatePrefs(accountId, (p) => {
    p.pinned = without(p.pinned, key)
    p.pinned.splice(index ?? p.pinned.length, 0, key)
    p.hidden = without(p.hidden, key)
    p.pulled = without(p.pulled, key)
  })
}

export function unpinTopic(accountId: string, key: string): void {
  updatePrefs(accountId, (p) => {
    p.pinned = without(p.pinned, key)
  })
}

export function reorderPinned(accountId: string, keys: string[]): void {
  updatePrefs(accountId, (p) => {
    p.pinned = keys
  })
}

export function hideTopic(accountId: string, key: string): void {
  updatePrefs(accountId, (p, s) => {
    p.pinned = without(p.pinned, key)
    p.pulled = without(p.pulled, key)
    if (!p.hidden.includes(key)) p.hidden.push(key)
    if (s.focusedTopic[accountId] === key) s.focusedTopic[accountId] = null
  })
}

export function unhideTopic(accountId: string, key: string): void {
  updatePrefs(accountId, (p) => {
    p.hidden = without(p.hidden, key)
  })
}

/** Makes sure that a topic has a column, then focuses it. */
export function revealTopic(accountId: string, key: string): void {
  updatePrefs(accountId, (p, s) => {
    p.hidden = without(p.hidden, key)
    if (!p.pinned.includes(key) && !p.pulled.includes(key)) p.pulled.push(key)
    s.focusedTopic[accountId] = key
  })
}

export function focusTopic(accountId: string, key: string | null): void {
  if (useApp.getState().focusedTopic[accountId] === key) return
  setApp((s) => {
    s.focusedTopic[accountId] = key
  })
}

export function setDraftOpen(accountId: string, open: boolean): void {
  setApp((s) => {
    s.draftOpen[accountId] = open
  })
}

export function setOverviewOpen(open: boolean): void {
  setApp((s) => {
    s.overviewOpen = open
  })
}
