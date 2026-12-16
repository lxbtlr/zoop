import { Pencil, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  pollNewOption,
  pollQuestion,
  pollVote,
  todoNewTask,
  todoStrike,
  todoTitle,
  widgetOf,
  type Poll,
  type Todo,
} from '@/lib/widgets'
import { sendWidgetEvent } from '@/state/message-ops'
import { useApp } from '@/state/store'
import type { Message } from '@/zulip/types'

/** The poll or to-do list of a message. A message without a valid widget shows `fallback`, its text. */
export function MessageWidget(props: { accountId: string; message: Message; fallback: React.ReactNode }) {
  const { accountId, message } = props
  const selfId = useApp((s) => s.sessions[accountId]?.userId ?? 0)
  const widget = useMemo(() => widgetOf(message, selfId), [message, selfId])
  if (!widget) return props.fallback

  const send = (data: object) =>
    sendWidgetEvent(accountId, message, data).catch((err) =>
      toast.error('Not saved', { description: err instanceof Error ? err.message : String(err) }),
    )

  return widget.kind === 'poll' ? (
    <PollView accountId={accountId} poll={widget} selfId={selfId} send={send} />
  ) : (
    <TodoView todo={widget} selfId={selfId} send={send} />
  )
}

const BOX = 'my-1 max-w-md rounded-lg border bg-foreground/[0.03] p-2.5'

function PollView(props: { accountId: string; poll: Poll; selfId: number; send: (data: object) => void }) {
  const { poll, selfId, send } = props
  const users = useApp((s) => s.sessions[props.accountId]?.users)
  const voters = new Set(poll.options.flatMap((o) => o.voters)).size
  const names = (ids: number[]) => ids.map((id) => (id === selfId ? 'You' : (users?.[id]?.full_name ?? 'Someone'))).join(', ')

  return (
    <div className={BOX}>
      <EditableTitle
        value={poll.question}
        empty="No question"
        editable={poll.senderId === selfId}
        onSave={(q) => send(pollQuestion(q))}
      />
      <div className="mt-2 space-y-1">
        {poll.options.map((o) => {
          const mine = o.voters.includes(selfId)
          const share = voters ? o.voters.length / voters : 0
          return (
            <button
              key={o.key}
              type="button"
              onClick={() => send(pollVote(o, selfId))}
              aria-pressed={mine}
              className={cn(
                'relative block w-full overflow-hidden rounded-md border px-2.5 py-1.5 text-left transition-colors hover:bg-foreground/5',
                mine && 'border-sky-400/50',
              )}
            >
              <span
                className={cn('absolute inset-y-0 left-0 transition-[width] duration-300', mine ? 'bg-sky-400/20' : 'bg-foreground/[0.07]')}
                style={{ width: `${share * 100}%` }}
              />
              <span className="relative flex items-center gap-2 text-[0.8125rem]">
                <span className="min-w-0 flex-1 break-words">{o.text}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{o.voters.length}</span>
              </span>
              {o.voters.length > 0 && (
                <span className="relative mt-0.5 block truncate text-[0.6875rem] text-muted-foreground">{names(o.voters)}</span>
              )}
            </button>
          )
        })}
      </div>
      <AddRow
        placeholder="Add an option"
        exists={(text) => poll.options.some((o) => o.text === text)}
        onAdd={(text) => send(pollNewOption(poll, text))}
      />
    </div>
  )
}

function TodoView(props: { todo: Todo; selfId: number; send: (data: object) => void }) {
  const { todo, send } = props
  return (
    <div className={BOX}>
      <EditableTitle
        value={todo.title}
        empty="Task list"
        editable={todo.senderId === props.selfId}
        onSave={(t) => send(todoTitle(t))}
      />
      <div className="mt-1.5 space-y-0.5">
        {todo.tasks.map((t) => (
          <label key={t.key} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 text-[0.8125rem] hover:bg-foreground/5">
            <input type="checkbox" checked={t.completed} onChange={() => send(todoStrike(t))} className="mt-[3px] shrink-0 accent-sky-400" />
            <span className={cn('min-w-0 break-words', t.completed && 'text-muted-foreground line-through')}>
              {t.title}
              {t.description && <span className="text-muted-foreground">: {t.description}</span>}
            </span>
          </label>
        ))}
      </div>
      <AddRow
        placeholder="Add a task"
        withDescription
        exists={(text) => todo.tasks.some((t) => t.title === text)}
        onAdd={(text, description) => send(todoNewTask(todo, text, description))}
      />
    </div>
  )
}

/** The question of a poll or the title of a list. Its author edits it with the pencil. */
function EditableTitle(props: { value: string; empty: string; editable: boolean; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)

  function save() {
    const next = draft?.trim()
    setDraft(null)
    if (next && next !== props.value) props.onSave(next)
  }

  if (draft !== null) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          else if (e.key === 'Escape') setDraft(null)
        }}
        className="w-full rounded-md border bg-transparent px-1.5 py-0.5 text-[0.8125rem] font-medium outline-none focus:border-foreground/20"
      />
    )
  }
  return (
    <div className="group/title flex items-start gap-1.5">
      <div className={cn('min-w-0 flex-1 text-[0.8125rem] font-medium break-words', !props.value && 'text-muted-foreground italic')}>
        {props.value || props.empty}
      </div>
      {props.editable && (
        <button
          type="button"
          aria-label="Edit"
          onClick={() => setDraft(props.value)}
          className="rounded p-0.5 text-muted-foreground opacity-0 group-hover/title:opacity-100 hover:text-foreground focus-visible:opacity-100 max-md:opacity-100"
        >
          <Pencil className="size-3" />
        </button>
      )}
    </div>
  )
}

/** A field that adds an option or a task. Enter adds it. */
function AddRow(props: {
  placeholder: string
  withDescription?: boolean
  exists: (text: string) => boolean
  onAdd: (text: string, description: string) => void
}) {
  const [text, setText] = useState('')
  const [description, setDescription] = useState('')
  const value = text.trim()
  const duplicate = !!value && props.exists(value)

  function add() {
    if (!value || duplicate) return
    props.onAdd(value, description.trim())
    setText('')
    setDescription('')
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      add()
    }
  }

  return (
    <div className="mt-2 flex items-center gap-2 border-t border-foreground/5 pt-2">
      <Plus className="size-3 shrink-0 text-muted-foreground" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={props.placeholder}
        className="min-w-0 flex-1 bg-transparent text-[0.8125rem] outline-none placeholder:text-muted-foreground/60"
      />
      {props.withDescription && (
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Description"
          className="min-w-0 flex-1 bg-transparent text-[0.75rem] text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
      )}
      {duplicate && <span className="shrink-0 text-[0.6875rem] text-attention/80">Already there</span>}
    </div>
  )
}
