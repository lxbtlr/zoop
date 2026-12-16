import { LineSquiggle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  channelSuggestions,
  resolveChannel,
  topicSuggestions,
  emojiSuggestions,
  findTrigger,
  userSuggestions,
  type Suggestion,
} from '@/lib/autocomplete'
import { cn } from '@/lib/utils'
import { ensureTopics } from '@/state/actions'
import { useApp } from '@/state/store'

const MAX_COMPOSER_HEIGHT = 220

/**
 * One text field of the composer, with its own suggestion list. Keys that the
 * suggestion list does not take go to `onKeyDown`.
 */
export function ComposerField(props: {
  accountId: string
  inputRef?: (el: HTMLTextAreaElement | null) => void
  /** The main field: other code finds it by its `data-composer` attribute. */
  mainField?: boolean
  value: string
  onChange: (value: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
  className?: string
  onFocus?: () => void
  onBlur?: () => void
  placeholder: string
}) {
  const { inputRef } = props
  const own = useRef<HTMLTextAreaElement | null>(null)
  const ac = useAutocomplete(props.accountId)
  const setRefs = useCallback(
    (el: HTMLTextAreaElement | null) => {
      own.current = el
      inputRef?.(el)
    },
    [inputRef],
  )

  // Grow with the content, up to a limit.
  useEffect(() => {
    const el = own.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT)}px`
  }, [props.value])

  function accept(s: Suggestion) {
    const el = own.current
    if (!ac.trigger || !el) return
    const start = ac.trigger.start
    const caret = el.selectionStart
    props.onChange(props.value.slice(0, start) + s.insert + props.value.slice(caret))
    ac.dismiss()
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + s.insert.length, start + s.insert.length)
    })
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (ac.items.length > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        ac.move(e.key === 'ArrowDown' ? 1 : -1)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        accept(ac.items[ac.index])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        ac.dismiss()
        return
      }
    }
    props.onKeyDown(e)
  }

  return (
    <div className="relative min-w-0 flex-1">
      {ac.items.length > 0 && <SuggestionList items={ac.items} index={ac.index} onPick={accept} onHover={ac.setIndex} />}
      <textarea
        ref={setRefs}
        data-composer={props.mainField ? '' : undefined}
        // The composer moves the caret through its fields by this attribute.
        data-field
        rows={1}
        value={props.value}
        onChange={(e) => {
          props.onChange(e.target.value)
          ac.update(e.target.value, e.target.selectionStart)
        }}
        onSelect={(e) => ac.update(e.currentTarget.value, e.currentTarget.selectionStart)}
        onBlur={() => {
          setTimeout(ac.dismiss, 100)
          props.onBlur?.()
        }}
        onFocus={props.onFocus}
        onKeyDown={onKeyDown}
        onPaste={(e) => {
          ac.dismiss()
          props.onPaste(e)
        }}
        placeholder={props.placeholder}
        className={cn(
          'block max-h-[220px] w-full resize-none bg-transparent px-3 py-2 text-[0.8125rem] leading-5 outline-none select-text placeholder:text-muted-foreground/70',
          props.className,
        )}
      />
    </div>
  )
}

function useAutocomplete(accountId: string) {
  const [trigger, setTrigger] = useState<ReturnType<typeof findTrigger>>(null)
  const [items, setItems] = useState<Suggestion[]>([])
  const [index, setIndex] = useState(0)
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === accountId)?.realmUrl ?? '')
  // Emoji results arrive late; a newer request makes older results stale.
  const request = useRef(0)

  const apply = useCallback((list: Suggestion[]) => {
    setItems(list)
    setIndex(0)
  }, [])

  const update = useCallback(
    (text: string, caret: number) => {
      const t = findTrigger(text, caret)
      const id = ++request.current
      setTrigger(t)
      const session = useApp.getState().sessions[accountId]
      if (!t || !session) return apply([])
      if (t.trigger === '@') apply(userSuggestions(session, t.query, realmUrl))
      else if (t.trigger === '#') apply(channelSuggestions(session, t.query))
      else if (t.trigger === '>') {
        const streamId = resolveChannel(session, t.channel ?? '')
        if (streamId === null) return apply([])
        apply(topicSuggestions(session, streamId, t.query))
        // A channel not opened yet has no topic list: load it, then suggest again.
        if (!session.topics[streamId]?.list.length) {
          void ensureTopics(accountId, streamId).then(() => {
            const fresh = useApp.getState().sessions[accountId]
            if (id === request.current && fresh) apply(topicSuggestions(fresh, streamId, t.query))
          })
        }
      } else
        void emojiSuggestions(accountId, t.query).then((list) => {
          if (id === request.current) apply(list)
        })
    },
    [accountId, realmUrl, apply],
  )

  const dismiss = useCallback(() => {
    request.current++
    setTrigger(null)
    setItems([])
  }, [])

  return {
    trigger,
    items,
    index,
    setIndex,
    update,
    dismiss,
    move: (delta: number) => setIndex((i) => (i + delta + items.length) % items.length),
  }
}

function SuggestionList(props: {
  items: Suggestion[]
  index: number
  onPick: (s: Suggestion) => void
  onHover: (i: number) => void
}) {
  return (
    <div className="absolute inset-x-0 bottom-full z-30 mb-1 overflow-hidden rounded-lg border bg-popover p-1 shadow-xl animate-in fade-in-0 slide-in-from-bottom-1">
      {props.items.map((s, i) => (
        <button
          key={s.key}
          type="button"
          // Keep focus in the textarea.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => props.onPick(s)}
          onMouseEnter={() => props.onHover(i)}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[0.8125rem]',
            i === props.index && 'bg-accent',
          )}
        >
          <span className="flex size-5 shrink-0 items-center justify-center text-[0.875rem]" style={{ color: s.color }}>
            {s.image ? (
              <img src={s.image} alt="" className="size-5 rounded object-cover" />
            ) : s.icon === 'topic' ? (
              <LineSquiggle className="size-4" />
            ) : (
              s.glyph
            )}
          </span>
          <span className="truncate">{s.label}</span>
          {s.detail && <span className="ml-auto truncate text-xs text-muted-foreground">{s.detail}</span>}
        </button>
      ))}
    </div>
  )
}
