import { ListChecks, Plus } from 'lucide-react'
import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { AddonHeader } from './AddonHeader'
import { NO_TASK, type Task } from './todo-task'
import { ADDON_INPUT, focusRow, isEnter, type AddonEditorProps } from './types'

export type TodoState = { title: string; tasks: Task[] }

/**
 * A titled list of tasks that people check off. Enter in a task adds the next
 * one; Enter in an empty task sends. Backspace in an empty task removes it.
 */
export function TodoEditor(props: AddonEditorProps<TodoState>) {
  const root = useRef<HTMLDivElement>(null)
  const { state, onChange } = props

  function setTask(i: number, patch: Partial<Task>) {
    onChange((s) => ({ ...s, tasks: s.tasks.map((t, j) => (j === i ? { ...t, ...patch } : t)) }))
  }

  function addAfter(i: number) {
    onChange((s) => ({ ...s, tasks: [...s.tasks.slice(0, i + 1), NO_TASK, ...s.tasks.slice(i + 1)] }))
    focusRow(root.current, i + 1)
  }

  function removeAt(i: number) {
    onChange((s) => ({ ...s, tasks: s.tasks.filter((_, j) => j !== i) }))
    focusRow(root.current, Math.max(0, i - 1))
  }

  return (
    <div ref={root}>
      <AddonHeader icon={ListChecks} label="To-do list" />
      <input
        data-field
        value={state.title}
        onChange={(e) => onChange((s) => ({ ...s, title: e.target.value }))}
        onKeyDown={(e) => {
          if (isEnter(e)) {
            e.preventDefault()
            focusRow(root.current, 0)
          } else props.onFieldKeyDown(e)
        }}
        onPaste={props.onPaste}
        onFocus={props.onFocus}
        placeholder="Name the list"
        className={cn(ADDON_INPUT, 'font-medium')}
      />
      {state.tasks.map((task, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="size-3 shrink-0 rounded-[3px] border border-muted-foreground/50" />
          <input
            data-field
            data-row
            value={task.title}
            onChange={(e) => setTask(i, { title: e.target.value })}
            onKeyDown={(e) => {
              if (isEnter(e) && task.title.trim()) {
                e.preventDefault()
                addAfter(i)
              } else if (e.key === 'Backspace' && task.title === '' && !task.description && state.tasks.length > 1) {
                e.preventDefault()
                removeAt(i)
              } else props.onFieldKeyDown(e)
            }}
            onPaste={props.onPaste}
            onFocus={props.onFocus}
            placeholder={`Task ${i + 1}`}
            className={cn(ADDON_INPUT, 'flex-1')}
          />
          <input
            data-field
            value={task.description}
            onChange={(e) => setTask(i, { description: e.target.value })}
            onKeyDown={(e) => {
              if (isEnter(e) && task.title.trim()) {
                e.preventDefault()
                addAfter(i)
              } else props.onFieldKeyDown(e)
            }}
            onPaste={props.onPaste}
            onFocus={props.onFocus}
            placeholder="Description"
            className={cn(ADDON_INPUT, 'flex-1 text-[0.75rem] text-muted-foreground')}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => addAfter(state.tasks.length - 1)}
        className="mt-0.5 flex items-center gap-2 text-[0.75rem] text-muted-foreground hover:text-foreground"
      >
        <Plus className="size-3" />
        Add task
      </button>
    </div>
  )
}
