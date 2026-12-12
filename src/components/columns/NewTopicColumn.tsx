import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { focusColumnComposer } from '@/lib/column-focus'
import { focusTopic, revealTopic, sendStreamMessage, setDraftOpen } from '@/state/actions'
import { topicKey } from '@/state/narrow'
import { useApp, type Account } from '@/state/store'
import { Composer } from './Composer'
import { COLUMN_WIDTH } from './TopicColumn'

export const DRAFT_KEY = '\u0000draft'

/** A column to start a topic. It becomes a normal topic column after the first message. */
export function NewTopicColumn(props: { account: Account; streamId: number; streamName: string }) {
  const { account, streamId } = props
  const [topic, setTopic] = useState('')
  const topicRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLElement>(null)
  const focused = useApp((s) => s.focusedTopic[account.id] === DRAFT_KEY)

  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'nearest' })
    topicRef.current?.focus()
  }, [])

  async function send(content: string) {
    const name = topic.trim()
    await sendStreamMessage(account.id, streamId, name, content)
    const key = topicKey(name)
    setDraftOpen(account.id, false)
    revealTopic(account.id, key)
    // The column exists after the next render.
    requestAnimationFrame(() => focusColumnComposer(key))
  }

  return (
    <section
      ref={rootRef}
      onPointerDownCapture={() => focusTopic(account.id, DRAFT_KEY)}
      className="relative flex h-full shrink-0 snap-start flex-col border-r bg-white/[0.018]"
      style={{ width: COLUMN_WIDTH }}
    >
      <div className={`absolute inset-x-0 top-0 h-[2px] bg-ring transition-opacity ${focused ? 'opacity-100' : 'opacity-0'}`} />
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b pr-2 pl-3.5">
        <span className="text-[13px] font-medium">New topic</span>
        <button
          aria-label="Discard new topic"
          onClick={() => setDraftOpen(account.id, false)}
          className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </header>
      <div className="flex flex-1 items-center justify-center px-8 text-center text-muted-foreground">
        Name the topic, then write the first message.
      </div>
      <Composer
        placeholder={`Message #${props.streamName}`}
        topicInput={{ value: topic, onChange: setTopic, ref: topicRef }}
        onFocus={() => focusTopic(account.id, DRAFT_KEY)}
        onSend={send}
      />
    </section>
  )
}
