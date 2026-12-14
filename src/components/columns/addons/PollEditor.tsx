import { ChartBar, Plus } from 'lucide-react'
import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { AddonHeader } from './AddonHeader'
import { ADDON_INPUT, focusRow, isEnter, type AddonEditorProps } from './types'

export type PollState = { question: string; options: string[] }

/**
 * A question and its options. Enter in an option adds the next one; Enter in
 * an empty option sends. Backspace in an empty option removes it.
 */
export function PollEditor(props: AddonEditorProps<PollState>) {
  const root = useRef<HTMLDivElement>(null)
  const { state, onChange } = props

  function addAfter(i: number) {
    onChange((s) => ({ ...s, options: [...s.options.slice(0, i + 1), '', ...s.options.slice(i + 1)] }))
    focusRow(root.current, i + 1)
  }

  function removeAt(i: number) {
    onChange((s) => ({ ...s, options: s.options.filter((_, j) => j !== i) }))
    focusRow(root.current, Math.max(0, i - 1))
  }

  return (
    <div ref={root}>
      <AddonHeader icon={ChartBar} label="Poll" />
      <input
        data-field
        value={state.question}
        onChange={(e) => onChange((s) => ({ ...s, question: e.target.value }))}
        onKeyDown={(e) => {
          if (isEnter(e)) {
            e.preventDefault()
            focusRow(root.current, 0)
          } else props.onFieldKeyDown(e)
        }}
        onPaste={props.onPaste}
        onFocus={props.onFocus}
        placeholder="Ask a question"
        className={cn(ADDON_INPUT, 'font-medium')}
      />
      {state.options.map((option, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="size-3 shrink-0 rounded-full border border-muted-foreground/50" />
          <input
            data-field
            data-row
            value={option}
            onChange={(e) => onChange((s) => ({ ...s, options: s.options.map((o, j) => (j === i ? e.target.value : o)) }))}
            onKeyDown={(e) => {
              if (isEnter(e) && option.trim()) {
                e.preventDefault()
                addAfter(i)
              } else if (e.key === 'Backspace' && option === '' && state.options.length > 1) {
                e.preventDefault()
                removeAt(i)
              } else props.onFieldKeyDown(e)
            }}
            onPaste={props.onPaste}
            onFocus={props.onFocus}
            placeholder={`Option ${i + 1}`}
            className={ADDON_INPUT}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => addAfter(state.options.length - 1)}
        className="mt-0.5 flex items-center gap-2 text-[0.75rem] text-muted-foreground hover:text-foreground"
      >
        <Plus className="size-3" />
        Add option
      </button>
    </div>
  )
}
