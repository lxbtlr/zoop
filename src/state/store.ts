import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import type { QueueStatus } from '@/zulip/event-queue'
import type { Message, Subscription, User } from '@/zulip/types'

/** A signed-in identity on one Zulip server. Persisted, without the API key. */
export type Account = {
  id: string
  realmUrl: string
  email: string
  userId: number
  realmName: string
  realmIcon: string | null
}

/**
 * How the user arranged the topic columns of one channel. Persisted.
 * Lists hold topic keys (see `topicKey`).
 */
export type TopicPrefs = {
  /** Pinned topics, in the user's order. They come first in the strip. */
  pinned: string[]
  /** Topics that never get a column. */
  hidden: string[]
  /** Older topics that the user pulled into the strip from the overview. */
  pulled: string[]
}

export type Topic = { name: string; maxId: number }

export type TopicList = {
  /** Most recent first. */
  list: Topic[]
  loading: boolean
  /** True when events made the list unreliable, for example a topic move. */
  stale: boolean
}

export type NarrowState = {
  /** Message ids, sorted ascending. */
  ids: number[]
  foundOldest: boolean
  foundNewest: boolean
  loading: boolean
  error?: string
}

/** Live server state for one account. Not persisted: rebuilt from /register. */
export type Session = {
  status: QueueStatus | 'signed-out'
  error?: string
  users: Record<number, User>
  subscriptions: Record<number, Subscription>
  /** Unread message ids, by stream id, then by topic key. */
  unread: Record<number, Record<string, number[]>>
  topics: Record<number, TopicList>
  messages: Record<number, Message>
  narrows: Record<string, NarrowState>
}

export type AppState = {
  /** True after the persisted state loads from disk. */
  hydrated: boolean
  accounts: Account[]
  activeAccountId: string | null
  sessions: Record<string, Session>
  /** Selected channel, by account id. */
  activeStream: Record<string, number | null>
  /** Topic arrangement, by account id, then by stream id. */
  topicPrefs: Record<string, Record<number, TopicPrefs>>
  /** Topic key of the focused column, by account id. */
  focusedTopic: Record<string, string | null>
  /** True while the new-topic column shows, by account id. */
  draftOpen: Record<string, boolean>
  leftSidebarOpen: boolean
  rightSidebarOpen: boolean
  overviewOpen: boolean
  /** True while the add-organization flow shows over the signed-in app. */
  addingAccount: boolean
  channelPickerOpen: boolean
}

export const emptySession = (): Session => ({
  status: 'connecting',
  users: {},
  subscriptions: {},
  unread: {},
  topics: {},
  messages: {},
  narrows: {},
})

export const emptyPrefs = (): TopicPrefs => ({ pinned: [], hidden: [], pulled: [] })

export const useApp = create<AppState>()(
  immer(() => ({
    hydrated: false,
    accounts: [],
    activeAccountId: null,
    sessions: {},
    activeStream: {},
    topicPrefs: {},
    focusedTopic: {},
    draftOpen: {},
    leftSidebarOpen: true,
    rightSidebarOpen: false,
    overviewOpen: false,
    addingAccount: false,
    channelPickerOpen: false,
  })),
)

export const setApp = useApp.setState

export function useActiveAccount(): Account | null {
  return useApp((s) => s.accounts.find((a) => a.id === s.activeAccountId) ?? null)
}

export function useSession(accountId: string | null | undefined): Session | undefined {
  return useApp((s) => (accountId ? s.sessions[accountId] : undefined))
}

/** Total unread count of one stream. */
export function streamUnread(session: Session | undefined, streamId: number): number {
  const byTopic = session?.unread[streamId]
  if (!byTopic) return 0
  let n = 0
  for (const ids of Object.values(byTopic)) n += ids.length
  return n
}
