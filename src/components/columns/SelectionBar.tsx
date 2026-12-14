import { X } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { actionsFor, labelFor, runAction } from '@/actions/registry'
import type { Target } from '@/actions/types'
import { useDialog } from '@/components/dialogs/ui'
import { stopSelect } from '@/lib/message-select'
import { cn } from '@/lib/utils'
import { parseNarrowKey } from '@/state/narrow'
import { useApp } from '@/state/store'

/**
 * The actions for the selected messages of a column. It takes the place of
 * the column's composer while the selection exists. Escape ends the selection.
 */
export function SelectionBar(props: { accountId: string; narrowKey: string; ids: number[]; className?: string }) {
  const { accountId, narrowKey, ids } = props
  const messages = useApp((s) => s.sessions[accountId]?.messages)
  const target = useMemo((): Extract<Target, { kind: 'messages' }> => {
    const list = ids.flatMap((id) => (messages?.[id] ? [messages[id]] : []))
    return { kind: 'messages', accountId, messages: list, spec: parseNarrowKey(narrowKey) }
  }, [ids, messages, accountId, narrowKey])
  const actions = actionsFor(target)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // An open dialog or menu takes Escape first.
      if (e.key !== 'Escape' || e.defaultPrevented || useDialog.getState().request) return
      stopSelect()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const n = target.messages.length
  return (
    <div className={cn('relative shrink-0 px-3 pb-3', props.className)}>
      <div className="flex h-10 items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/5 pr-1 pl-3">
        <span className="mr-auto truncate text-[0.8125rem] font-medium tabular-nums">
          {n === 1 ? '1 message selected' : `${n} messages selected`}
        </span>
        {actions.length === 0 && <span className="truncate text-xs text-muted-foreground">No actions for these messages</span>}
        {actions.map((a) => {
          const Icon = a.icon
          return (
            <button
              key={a.id}
              onClick={() => void runAction(a, target as never)}
              className={cn(
                'flex h-7 items-center gap-1.5 rounded-md px-2 text-[0.8125rem] hover:bg-accent [&_svg]:size-3.5',
                a.destructive && 'text-destructive',
              )}
            >
              {Icon && <Icon />}
              {labelFor(a, target)}
            </button>
          )
        })}
        <button
          onClick={stopSelect}
          aria-label="End selection"
          title="End selection (Esc)"
          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
        >
          <X />
        </button>
      </div>
    </div>
  )
}
