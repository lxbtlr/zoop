import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const MAX_COMPOSER_HEIGHT = 220

/**
 * Minimal message input. Enter sends, Shift+Enter adds a line, Escape leaves.
 * With `topicInput`, a topic field shows above the message field.
 */
export function Composer(props: {
  ref?: React.Ref<HTMLTextAreaElement>
  placeholder: string
  topicInput?: { value: string; onChange: (value: string) => void; ref?: React.Ref<HTMLInputElement> }
  onFocus?: () => void
  onSend: (content: string) => Promise<void>
}) {
  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)
  const textRef = useRef<HTMLTextAreaElement | null>(null)

  const { ref } = props
  const setRefs = useCallback(
    (el: HTMLTextAreaElement | null) => {
      textRef.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) (ref as React.RefObject<HTMLTextAreaElement | null>).current = el
    },
    [ref],
  )

  // Grow with the content, up to a limit.
  useEffect(() => {
    const el = textRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT)}px`
  }, [content])

  async function send() {
    const text = content.trim()
    if (!text || sending) return
    setSending(true)
    try {
      await props.onSend(text)
      setContent('')
    } catch (err) {
      toast.error('Message not sent', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="shrink-0 px-3 pb-3">
      <div
        className={cn(
          'rounded-lg border bg-input/30 transition-colors focus-within:border-white/20 focus-within:bg-input/50',
          sending && 'opacity-60',
        )}
      >
        {props.topicInput && (
          <input
            ref={props.topicInput.ref}
            value={props.topicInput.value}
            onChange={(e) => props.topicInput!.onChange(e.target.value)}
            onFocus={props.onFocus}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                textRef.current?.focus()
              }
            }}
            placeholder="Topic"
            spellCheck={false}
            className="block w-full border-b border-white/5 bg-transparent px-3 pt-2 pb-1.5 text-[12px] font-medium outline-none placeholder:text-muted-foreground/70"
          />
        )}
        <textarea
          ref={setRefs}
          rows={1}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onFocus={props.onFocus}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            } else if (e.key === 'Escape') {
              e.currentTarget.blur()
            }
          }}
          placeholder={props.placeholder}
          className="block max-h-[220px] w-full resize-none bg-transparent px-3 py-2 text-[13px] leading-5 outline-none select-text placeholder:text-muted-foreground/70"
        />
      </div>
    </div>
  )
}
