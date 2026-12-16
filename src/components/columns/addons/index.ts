import { ChartBar, ListChecks, Quote as QuoteIcon } from 'lucide-react'
import type { Quote } from '@/state/store'
import { PollEditor, type PollState } from './PollEditor'
import { ReplyEditor, type ReplyState } from './ReplyEditor'
import { NO_TASK, type Task } from './todo-task'
import { TodoEditor, type TodoState } from './TodoEditor'
import { defineAddon, type AddonKind } from './types'

export const replyState = (quote: Quote): ReplyState => ({ quote, text: '' })

export const replyAddon = defineAddon<ReplyState>({
  kind: 'reply',
  label: 'Reply',
  description: 'A quoted message and your reply to it',
  icon: QuoteIcon,
  exclusive: false,
  // A quote alone is a message.
  isEmpty: () => false,
  toMarkdown: (s) => [s.quote.markdown, s.text.trim()].filter(Boolean).join('\n'),
  Editor: ReplyEditor,
})

export const pollAddon = defineAddon<PollState>({
  kind: 'poll',
  label: 'Poll',
  description: 'A question that people vote on',
  icon: ChartBar,
  exclusive: true,
  create: () => ({ question: '', options: ['', ''] }),
  isEmpty: (s) => !s.question.trim() && s.options.every((o) => !o.trim()),
  // Zulip: `/poll Question`, then one option on each line.
  toMarkdown: (s) =>
    [['/poll', s.question.trim()].filter(Boolean).join(' '), ...s.options.map((o) => o.trim()).filter(Boolean)].join('\n'),
  Editor: PollEditor,
})

/** A task line: Zulip splits the title from the description at the first ": ". */
const taskLine = (t: Task) => [t.title.trim(), t.description.trim()].filter(Boolean).join(': ')

export const todoAddon = defineAddon<TodoState>({
  kind: 'todo',
  label: 'To-do list',
  description: 'Tasks that people check off',
  icon: ListChecks,
  exclusive: true,
  create: () => ({ title: '', tasks: [NO_TASK] }),
  isEmpty: (s) => !s.title.trim() && s.tasks.every((t) => !t.title.trim()),
  // Zulip: `/todo Title`, then one task on each line.
  toMarkdown: (s) =>
    [['/todo', s.title.trim()].filter(Boolean).join(' '), ...s.tasks.filter((t) => t.title.trim()).map(taskLine)].join('\n'),
  Editor: TodoEditor,
})

/** All addon kinds, in the order of the + menu. */
export const ADDONS: AddonKind[] = [replyAddon, pollAddon, todoAddon]

export const addonKind = (kind: string): AddonKind | undefined => ADDONS.find((k) => k.kind === kind)
