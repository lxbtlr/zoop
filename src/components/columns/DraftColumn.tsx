import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { UserAvatar } from '@/components/shell/Identity'
import { PresenceDot } from '@/components/shell/Presence'
import { focusColumnComposer } from '@/lib/column-focus'
import { cn } from '@/lib/utils'
import { focusColumn, openDm, revealColumn, sendTo, setDraftOpen } from '@/state/actions'
import { topicKey } from '@/state/narrow'
import { useApp, viewStreamId, type Account, type ViewKey } from '@/state/store'
import { Composer } from './Composer'
import { COLUMN_WIDTH } from './StripColumn'
import { deleteDraft, getDraft, newTopicDraftKey, updateDraft } from '@/state/drafts'

export const DRAFT_KEY = '\u0000draft'

/**
 * A column to start a conversation: a new topic in a channel view, or a new
 * DM in the DM view.
 */
export function DraftColumn(props: { account: Account; view: ViewKey; streamName?: string }) {
  const { account, view } = props
  const rootRef = useRef<HTMLElement>(null)
  const focused = useApp((s) => s.focusedColumn[account.id] === DRAFT_KEY)
  const streamId = viewStreamId(view)

  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'nearest' })
  }, [])

  return (
    <section
      ref={rootRef}
      onPointerDownCapture={() => focusColumn(account.id, DRAFT_KEY)}
      className="relative flex h-full shrink-0 flex-col border-r bg-[color-mix(in_oklch,var(--background),white_1.8%)]"
      style={{ width: COLUMN_WIDTH }}
    >
      <div className={cn('absolute inset-x-0 top-0 h-[2px] bg-ring transition-opacity', focused ? 'opacity-100' : 'opacity-0')} />
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b pr-2 pl-3.5">
        <span className="text-[0.8125rem] font-medium">{streamId === null ? 'New message' : 'New topic'}</span>
        <button
          aria-label="Discard"
          onClick={() => setDraftOpen(account.id, false)}
          className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </header>
      {streamId === null ? (
        <RecipientPicker account={account} />
      ) : (
        <NewTopic account={account} streamId={streamId} streamName={props.streamName ?? ''} />
      )}
    </section>
  )
}

function NewTopic(props: { account: Account; streamId: number; streamName: string }) {
  const { account, streamId } = props
  const draftKey = newTopicDraftKey(streamId)
  const [topic, setTopic] = useState(() => getDraft(account.id, draftKey)?.topic ?? '')
  const topicRef = useRef<HTMLInputElement>(null)

  function changeTopic(value: string) {
    setTopic(value)
    updateDraft(account.id, draftKey, { topic: value })
  }

  useEffect(() => topicRef.current?.focus(), [])

  async function send(content: string) {
    const name = topic.trim()
    await sendTo(account.id, { kind: 'stream', streamId }, content, name)
    deleteDraft(account.id, draftKey)
    const key = topicKey(name)
    setDraftOpen(account.id, false)
    revealColumn(account.id, key)
    // The column exists after the next render.
    requestAnimationFrame(() => focusColumnComposer(key))
  }

  return (
    <>
      <div className="flex flex-1 items-center justify-center px-8 text-center text-muted-foreground">
        Name the topic, then write the first message.
      </div>
      <Composer
        accountId={account.id}
        placeholder={`Message #${props.streamName}`}
        draftKey={draftKey}
        topicInput={{ value: topic, onChange: changeTopic, ref: topicRef }}
        onFocus={() => focusColumn(account.id, DRAFT_KEY)}
        onSend={send}
      />
    </>
  )
}

function RecipientPicker({ account }: { account: Account }) {
  const users = useApp((s) => s.sessions[account.id]?.users)
  const selfId = useApp((s) => s.sessions[account.id]?.userId)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const matches = useMemo(() => {
    const q = query.toLowerCase()
    return Object.values(users ?? {})
      .filter((u) => u.is_active !== false && u.user_id !== selfId)
      .filter((u) => !q || u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .sort((a, b) => Number(a.is_bot) - Number(b.is_bot) || a.full_name.localeCompare(b.full_name))
      .slice(0, 50)
  }, [users, selfId, query])

  function pick(userId: number) {
    const key = openDm(account.id, [userId])
    requestAnimationFrame(() => focusColumnComposer(key))
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <input
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIndex(0)
        }}
        onFocus={() => focusColumn(account.id, DRAFT_KEY)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const d = e.key === 'ArrowDown' ? 1 : -1
            setIndex((i) => Math.max(0, Math.min(matches.length - 1, i + d)))
          } else if (e.key === 'Enter' && matches[index]) {
            e.preventDefault()
            pick(matches[index].user_id)
          } else if (e.key === 'Escape') {
            setDraftOpen(account.id, false)
          }
        }}
        placeholder="To: search people"
        spellCheck={false}
        className="mx-3 mt-3 rounded-lg border bg-input/30 px-3 py-2 outline-none focus:border-foreground/20"
      />
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {matches.map((u, i) => (
          <button
            key={u.user_id}
            onClick={() => pick(u.user_id)}
            onMouseEnter={() => setIndex(i)}
            className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left', i === index && 'bg-accent')}
          >
            <UserAvatar
              src={u.avatar_url ? new URL(u.avatar_url, account.realmUrl).toString() : null}
              name={u.full_name}
              className="size-6 rounded"
            />
            <span className="truncate">{u.full_name}</span>
            <PresenceDot accountId={account.id} userId={u.user_id} />
            <span className="ml-auto truncate text-xs text-muted-foreground">{u.email}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
