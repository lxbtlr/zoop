import { ZulipError, type ZulipClient } from './client'
import type { RegisterResponse, ZulipEvent } from './types'

export type QueueStatus = 'connecting' | 'live' | 'reconnecting' | 'error'

export type EventQueueHandlers = {
  /** Called after each (re-)registration with a fresh state snapshot. */
  onRegister: (snapshot: RegisterResponse) => void
  onEvents: (events: ZulipEvent[]) => void
  onStatus: (status: QueueStatus, error?: string) => void
}

const MAX_BACKOFF_MS = 30_000

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(t)
      resolve()
    })
  })

/**
 * Keeps one Zulip event queue alive: registers, long-polls for events, and
 * registers again when the server expires the queue.
 */
export class EventQueue {
  private readonly controller = new AbortController()
  private queueId: string | null = null
  private readonly client: ZulipClient
  private readonly handlers: EventQueueHandlers
  private readonly featureLevel: number

  constructor(client: ZulipClient, featureLevel: number, handlers: EventQueueHandlers) {
    this.client = client
    this.featureLevel = featureLevel
    this.handlers = handlers
  }

  /** The id of the registered queue, or null while registering. */
  get currentQueueId(): string | null {
    return this.queueId
  }

  start(): void {
    void this.run()
  }

  stop(): void {
    this.controller.abort()
    if (this.queueId) void this.client.deleteQueue(this.queueId).catch(() => {})
  }

  private async run(): Promise<void> {
    const signal = this.controller.signal
    let backoff = 1000
    let lastEventId = -1

    this.handlers.onStatus('connecting')

    while (!signal.aborted) {
      try {
        if (!this.queueId) {
          const snapshot = await this.client.register(this.featureLevel)
          if (signal.aborted) return
          this.queueId = snapshot.queue_id
          lastEventId = snapshot.last_event_id
          this.handlers.onRegister(snapshot)
          this.handlers.onStatus('live')
          backoff = 1000
        }

        const { events } = await this.client.getEvents(this.queueId, lastEventId, signal)
        if (signal.aborted) return
        if (events.length === 0) continue

        lastEventId = Math.max(lastEventId, ...events.map((e) => e.id))
        const real = events.filter((e) => e.type !== 'heartbeat')
        if (real.length) this.handlers.onEvents(real)
        backoff = 1000
      } catch (err) {
        if (signal.aborted) return
        if (err instanceof ZulipError && err.code === 'BAD_EVENT_QUEUE_ID') {
          // The server garbage-collected the queue. Take a new snapshot.
          this.queueId = null
          this.handlers.onStatus('reconnecting')
          continue
        }
        if (err instanceof ZulipError && (err.status === 401 || err.code === 'UNAUTHORIZED')) {
          this.handlers.onStatus('error', 'The server rejected the credentials. Sign in again.')
          return
        }
        this.handlers.onStatus('reconnecting', err instanceof Error ? err.message : String(err))
        await sleep(backoff, signal)
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
      }
    }
  }
}
