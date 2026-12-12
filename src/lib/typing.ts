import { clientFor } from '@/state/actions'
import { useApp } from '@/state/store'

type To = { userIds: number[] } | { streamId: number; topic: string }

/**
 * Sends typing notifications for one conversation, with the server's timing:
 * "start" when typing begins and again each started-wait period while it
 * goes on, "stop" after the stopped-wait period without input, or at once
 * when the text is sent or cleared.
 */
export class TypingNotifier {
  private lastStart = 0
  private stopTimer: ReturnType<typeof setTimeout> | undefined
  private readonly accountId: string
  private readonly to: To

  constructor(accountId: string, to: To) {
    this.accountId = accountId
    this.to = to
  }

  private send(op: 'start' | 'stop') {
    const session = useApp.getState().sessions[this.accountId]
    if (!session) return
    void clientFor(this.accountId)?.setTyping(op, this.to, session.featureLevel).catch(() => {})
  }

  /** Call on each edit. `hasText` false means the composer is empty. */
  input(hasText: boolean): void {
    if (!hasText) return this.stop()
    const timing = useApp.getState().sessions[this.accountId]?.timing
    if (!timing) return
    const now = Date.now()
    if (now - this.lastStart >= timing.typingStartedWaitMs) {
      this.lastStart = now
      this.send('start')
    }
    clearTimeout(this.stopTimer)
    this.stopTimer = setTimeout(() => this.stop(), timing.typingStoppedWaitMs)
  }

  /** Ends the typing indicator, if it is on. */
  stop(): void {
    clearTimeout(this.stopTimer)
    this.stopTimer = undefined
    if (this.lastStart === 0) return
    this.lastStart = 0
    this.send('stop')
  }
}
