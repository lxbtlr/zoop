import type { Message } from '@/zulip/types'

// The state of Zulip's poll and to-do widgets, built from a message's
// submessages as Zulip's web app builds it (web/src/poll_data.ts and
// web/src/todo_data.ts). The protocol is peer to peer: each client applies
// the same events in order and gets the same state.

/** A client adds at most this many options or tasks. */
const MAX_IDX = 1000

export type PollOption = {
  /** `sender,idx`: "canned" is the sender of the options that come with the message. */
  key: string
  text: string
  voters: number[]
}

export type Poll = { kind: 'poll'; senderId: number; question: string; options: PollOption[]; nextIdx: number }

export type TodoTask = {
  /** `idx,sender`: "canned" is the sender of the tasks that come with the message. */
  key: string
  title: string
  description: string
  completed: boolean
}

export type Todo = { kind: 'todo'; senderId: number; title: string; tasks: TodoTask[]; nextIdx: number }

export type Widget = Poll | Todo

/** True when a message has widget data: it shows as a widget, not as its text. */
export const hasWidget = (m: Message) => !!m.submessages?.some((x) => x.msg_type === 'widget')

type Data = Record<string, unknown>

function parse(content: string): Data | null {
  try {
    const value: unknown = JSON.parse(content)
    return value && typeof value === 'object' ? (value as Data) : null
  } catch {
    return null
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null)

/**
 * The widget of a message, or null when it has none. Only the sender of the
 * message can make it a widget, and only the sender can change the question
 * or the title. Anyone can vote, add options and tasks, and strike tasks.
 */
export function widgetOf(m: Message, selfId: number): Widget | null {
  const subs = (m.submessages ?? []).filter((x) => x.msg_type === 'widget')
  const first = subs[0]
  if (!first || first.sender_id !== m.sender_id) return null
  const def = parse(first.content)
  const extra = (def?.extra_data ?? {}) as Data
  const events = subs.slice(1).flatMap((x) => {
    const data = parse(x.content)
    return data ? [{ sender: x.sender_id, data }] : []
  })
  if (def?.widget_type === 'poll') return poll(m.sender_id, selfId, extra, events)
  if (def?.widget_type === 'todo') return todo(m.sender_id, selfId, extra, events)
  return null
}

function poll(senderId: number, selfId: number, extra: Data, events: { sender: number; data: Data }[]): Poll {
  const options = new Map<string, { text: string; voters: Set<number> }>()
  let question = str(extra.question)
  let nextIdx = 1

  const addOption = (sender: number | 'canned', idx: number | null, text: string) => {
    if (idx === null || idx < 0 || idx > MAX_IDX) return
    // The /poll syntax allows duplicate options; the widget shows one.
    if ([...options.values()].some((o) => o.text === text)) return
    options.set(`${sender},${idx}`, { text, voters: new Set() })
    if (sender === selfId && nextIdx <= idx) nextIdx = idx + 1
  }

  const canned = Array.isArray(extra.options) ? extra.options : []
  canned.forEach((text, i) => addOption('canned', i, str(text)))

  for (const { sender, data } of events) {
    if (data.type === 'new_option') addOption(sender, num(data.idx), str(data.option))
    else if (data.type === 'question' && sender === senderId) question = str(data.question)
    else if (data.type === 'vote') {
      const option = options.get(str(data.key))
      if (data.vote === 1) option?.voters.add(sender)
      else if (data.vote === -1) option?.voters.delete(sender)
    }
  }

  return {
    kind: 'poll',
    senderId,
    question,
    options: [...options].map(([key, o]) => ({ key, text: o.text, voters: [...o.voters] })),
    nextIdx,
  }
}

function todo(senderId: number, selfId: number, extra: Data, events: { sender: number; data: Data }[]): Todo {
  const tasks = new Map<string, TodoTask>()
  let title = str(extra.task_list_title)
  // The web app sends `++idx` for a new task, so the first index it sends is 2.
  let lastIdx = 1

  const addTask = (sender: number | 'canned', idx: number | null, taskTitle: string, description: string, completed: boolean) => {
    if (idx === null || idx < 0 || idx > MAX_IDX) return
    const key = `${idx},${sender}`
    if (![...tasks.values()].some((t) => t.title === taskTitle)) tasks.set(key, { key, title: taskTitle, description, completed })
    // A duplicate task still uses up its index.
    if (sender === selfId && lastIdx <= idx) lastIdx = idx + 1
  }

  const canned = Array.isArray(extra.tasks) ? (extra.tasks as Data[]) : []
  canned.forEach((t, i) => addTask('canned', i, str(t?.task), str(t?.desc), false))

  for (const { sender, data } of events) {
    if (data.type === 'new_task') addTask(sender, num(data.key), str(data.task), str(data.desc), data.completed === true)
    else if (data.type === 'new_task_list_title' && sender === senderId) title = str(data.title)
    else if (data.type === 'strike') {
      const task = tasks.get(str(data.key))
      if (task) task.completed = !task.completed
    }
  }

  return { kind: 'todo', senderId, title, tasks: [...tasks.values()], nextIdx: lastIdx + 1 }
}

// --- Outbound events --------------------------------------------------------

export const pollVote = (option: PollOption, selfId: number) => ({
  type: 'vote',
  key: option.key,
  vote: option.voters.includes(selfId) ? -1 : 1,
})

export const pollNewOption = (p: Poll, text: string) => ({ type: 'new_option', idx: p.nextIdx, option: text })

export const pollQuestion = (question: string) => ({ type: 'question', question })

export const todoNewTask = (t: Todo, title: string, description: string) => ({
  type: 'new_task',
  key: t.nextIdx,
  task: title,
  desc: description,
  completed: false,
})

export const todoStrike = (task: TodoTask) => ({ type: 'strike', key: task.key })

export const todoTitle = (title: string) => ({ type: 'new_task_list_title', title })
