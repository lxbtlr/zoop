import { inActiveView, isMuted } from '@/lib/notifications'
import { useApp } from '@/state/store'
import type { Message } from '@/zulip/types'

/** The click sounds in public/sounds/clicks. A message plays one of them at random. */
const CLICKS = Array.from({ length: 8 }, (_, i) => `/sounds/clicks/click${i + 1}.wav`)

/** Clicks closer together than this play once: a burst of messages does not rattle. */
const MIN_GAP_MS = 80

let context: AudioContext | null = null
let buffers: AudioBuffer[] = []
let lastPlay = 0

/**
 * Makes the audio context and decodes the clicks. Web views let audio start
 * only after the user's first interaction, so this waits for it. Returns a
 * function that stops the wait.
 */
export function primeSounds(): () => void {
  const stop = () => {
    window.removeEventListener('pointerdown', unlock, true)
    window.removeEventListener('keydown', unlock, true)
  }
  const unlock = () => {
    stop()
    if (context) return
    context = new AudioContext()
    const ctx = context
    void Promise.all(
      CLICKS.map((url) =>
        fetch(url)
          .then((r) => r.arrayBuffer())
          .then((data) => ctx.decodeAudioData(data))
          .catch(() => null),
      ),
    ).then((list) => {
      buffers = list.filter((b): b is AudioBuffer => b !== null)
    })
  }
  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('keydown', unlock, true)
  return stop
}

/**
 * Plays a random click for a new message, by the sound setting: for every
 * message outside muted channels and topics, for the messages of the active
 * view, or for none.
 */
export function clickForMessage(accountId: string, m: Message): void {
  const state = useApp.getState()
  const session = state.sessions[accountId]
  if (!session || state.messageSounds === 'off' || isMuted(session, m)) return
  if (state.messageSounds === 'view' && !inActiveView(accountId, m)) return
  play()
}

function play(): void {
  if (!context || buffers.length === 0) return
  const now = performance.now()
  if (now - lastPlay < MIN_GAP_MS) return
  lastPlay = now
  if (context.state === 'suspended') void context.resume()
  const source = context.createBufferSource()
  source.buffer = buffers[Math.floor(Math.random() * buffers.length)]
  source.connect(context.destination)
  source.start()
}
