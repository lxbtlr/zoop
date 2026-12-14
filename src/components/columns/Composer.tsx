import { ArrowUp, LineSquiggle, Paperclip, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  channelSuggestions,
  resolveChannel,
  topicSuggestions,
  emojiSuggestions,
  findTrigger,
  userSuggestions,
  type Suggestion,
} from '@/lib/autocomplete'
import { registerComposer } from '@/lib/composer-registry'
import { useIsMobile } from '@/lib/mobile'
import { cn } from '@/lib/utils'
import { clientFor, ensureTopics } from '@/state/actions'
import { useApp, type DraftAttachment, type DraftReply, type Quote } from '@/state/store'
import { getDraft, updateDraft } from '@/state/drafts'
import { attachmentLink, isImageName, type Attachment } from '@/lib/attachments'
import { AttachmentTray } from './ComposerAttachments'

const MAX_COMPOSER_HEIGHT = 220

/** Milliseconds of no typing before a draft saves. */
const DRAFT_SAVE_DELAY_MS = 300

/** Makes the ids of attachments and replies in all composers. */
let nextId = 0

/** A quote in the composer and the reply written under it. */
type Reply = DraftReply & { id: number }

/** The id of the main text field, below the replies. */
const MAIN = 0

/** The text of a message: each quote with its reply, then the main text, then the attachment links. */
function messageText(replies: DraftReply[], content: string, uploaded: DraftAttachment[]): string {
  const blocks = replies.map((r) => [r.quote.markdown, r.text.trim()].filter(Boolean).join('\n'))
  blocks.push(content.trim(), uploaded.map(attachmentLink).join('\n'))
  return blocks.filter(Boolean).join('\n\n')
}

/**
 * Message input. Enter sends, Shift+Enter adds a line, Escape leaves.
 * Typing @, # or : shows suggestions. Pasted or dropped files upload at once
 * and show as tiles below the text; their links go into the message when it sends.
 * A quoted message shows as a card with its own reply field; the up and down
 * arrows move between the fields at their first and last lines.
 * With `topicInput`, a topic field shows above the message field.
 */
export function Composer(props: {
  accountId: string
  /** Registers the composer for actions such as "Quote and reply". */
  columnKey?: string
  /** Keeps the unsent text under this key (see drafts.ts), across views and restarts. */
  draftKey?: string
  /** Text to start with, when there is no draft: the source of a message to edit. */
  initialContent?: string
  /** Puts the caret at the end of the text when the composer appears. */
  autoFocus?: boolean
  /** Escape, when no suggestion list is open. Without it, Escape leaves the field. */
  onEscape?: () => void
  /** Keeps the text while `onSend` runs, for an edit: the composer goes away when it succeeds. */
  keepOnSend?: boolean
  /** Up arrow in an empty composer: edits the user's last message. Returns false when there is none to edit. */
  onEditLast?: () => boolean
  className?: string
  ref?: React.Ref<HTMLTextAreaElement>
  placeholder: string
  topicInput?: { value: string; onChange: (value: string) => void; ref?: React.Ref<HTMLInputElement> }
  onFocus?: () => void
  /** Called with the text after each edit, and with "" after a send. */
  onInput?: (text: string) => void
  onSend: (content: string) => Promise<void>
}) {
  const { accountId, draftKey } = props
  const mobile = useIsMobile()
  const draft = draftKey ? getDraft(accountId, draftKey) : undefined
  const [content, setContent] = useState(() => draft?.content ?? props.initialContent ?? '')
  const [replies, setReplies] = useState<Reply[]>(() => (draft?.replies ?? []).map((r) => ({ ...r, id: ++nextId })))
  const [attachments, setAttachments] = useState<Attachment[]>(() =>
    (draft?.attachments ?? []).map((upload) => ({
      id: ++nextId,
      name: upload.filename,
      image: isImageName(upload.filename),
      upload,
    })),
  )
  const uploading = attachments.some((a) => !a.upload)
  const uploaded = useMemo(() => attachments.flatMap((a) => (a.upload ? [a.upload] : [])), [attachments])
  const savedReplies = useMemo(() => replies.map(({ quote, text }) => ({ quote, text })), [replies])
  const empty = !content.trim() && replies.length === 0 && attachments.length === 0
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // Text fields by id: MAIN, or the id of a reply. Field order is the replies, then MAIN.
  const fields = useRef(new Map<number, HTMLTextAreaElement>())
  const order = [...replies.map((r) => r.id), MAIN]
  const fieldRef = (id: number) => (el: HTMLTextAreaElement | null) => {
    if (el) fields.current.set(id, el)
    else fields.current.delete(id)
  }
  /** Puts the caret in a field, at its start or its end. */
  function focusField(id: number, at: 'start' | 'end') {
    const el = fields.current.get(id)
    if (!el) return
    el.focus()
    const pos = at === 'start' ? 0 : el.value.length
    el.setSelectionRange(pos, pos)
  }
  // A new quote takes the caret into its reply field after it renders.
  const focusNext = useRef<number | null>(null)
  useEffect(() => {
    if (focusNext.current === null) return
    focusField(focusNext.current, 'end')
    focusNext.current = null
  }, [replies])

  const { ref } = props
  const mainRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      fieldRef(MAIN)(el)
      if (typeof ref === 'function') ref(el)
      else if (ref) (ref as React.RefObject<HTMLTextAreaElement | null>).current = el
    },
    [ref],
  )

  // Local previews of pasted images go away with the composer.
  const current = useRef(attachments)
  useEffect(() => {
    current.current = attachments
  }, [attachments])
  useEffect(() => () => current.current.forEach(revokePreview), [])

  // Stable functions for the registry: they read state through setters only.
  const upload = useCallback(
    async (files: File[]) => {
      const client = clientFor(accountId)
      if (!client || files.length === 0) return
      const added = files.map((file): Attachment => {
        const image = file.type.startsWith('image/')
        return { id: ++nextId, name: file.name, image, preview: image ? URL.createObjectURL(file) : undefined }
      })
      setAttachments((list) => [...list, ...added])
      await Promise.all(
        added.map(async (a, i) => {
          try {
            const result = await client.uploadFile(files[i])
            setAttachments((list) => list.map((x) => (x.id === a.id ? { ...x, upload: result } : x)))
          } catch (err) {
            revokePreview(a)
            setAttachments((list) => list.filter((x) => x.id !== a.id))
            toast.error(`Upload of ${a.name} failed`, { description: err instanceof Error ? err.message : String(err) })
          }
        }),
      )
    },
    [accountId],
  )

  const addQuote = useCallback((quote: Quote) => {
    const id = ++nextId
    focusNext.current = id
    setReplies((list) => [...list, { id, quote, text: '' }])
  }, [])

  const { columnKey } = props
  useEffect(() => {
    if (!columnKey) return
    return registerComposer(columnKey, {
      insert: (text) => setContent((c) => (c && !c.endsWith('\n') ? `${c}\n${text}` : c + text)),
      quote: addQuote,
      attach: (files) => void upload(files),
    })
  }, [columnKey, addQuote, upload])

  // The draft saves when typing pauses, and when the composer goes away
  // (a view switch) with a save still waiting. Only finished uploads save.
  const unsaved = useRef<{ content: string; attachments: DraftAttachment[]; replies: DraftReply[] } | null>(null)
  useEffect(() => {
    if (!draftKey) return
    const next = { content, attachments: uploaded, replies: savedReplies }
    unsaved.current = next
    const timer = setTimeout(() => {
      updateDraft(accountId, draftKey, next)
      unsaved.current = null
    }, DRAFT_SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [accountId, draftKey, content, uploaded, savedReplies])
  useEffect(() => {
    if (!draftKey) return
    const pending = unsaved
    return () => {
      if (pending.current !== null) updateDraft(accountId, draftKey, pending.current)
    }
  }, [accountId, draftKey])

  const { autoFocus } = props
  useEffect(() => {
    if (autoFocus) focusField(MAIN, 'end')
  }, [autoFocus])

  function removeAttachment(a: Attachment) {
    revokePreview(a)
    setAttachments((list) => list.filter((x) => x.id !== a.id))
  }

  /** Removes a quote and its reply. The caret goes to the next field. */
  function removeReply(id: number) {
    const next = order[order.indexOf(id) + 1] ?? MAIN
    setReplies((list) => list.filter((r) => r.id !== id))
    requestAnimationFrame(() => focusField(next, 'start'))
  }

  async function send() {
    const text = messageText(replies, content, uploaded)
    if (!text || uploading) return
    if (props.keepOnSend) {
      try {
        await props.onSend(text)
      } catch (err) {
        toast.error('Message not saved', { description: err instanceof Error ? err.message : String(err) })
      }
      return
    }
    // The message shows at once as a local echo, so the composer clears at
    // once too; a failed send puts its parts back.
    const typed = content.trim()
    const sentAttachments = attachments
    const sentReplies = replies
    setContent('')
    setAttachments([])
    setReplies([])
    props.onInput?.('')
    requestAnimationFrame(() => focusField(MAIN, 'end'))
    try {
      await props.onSend(text)
      sentAttachments.forEach(revokePreview)
    } catch (err) {
      setContent((c) => (c && typed ? `${typed}\n${c}` : c || typed))
      setAttachments((list) => [...sentAttachments, ...list])
      setReplies((list) => [...sentReplies, ...list])
      toast.error('Message not sent', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  /** Keys of a field that the suggestion list did not take. */
  function onFieldKeyDown(id: number, e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget
    const collapsed = el.selectionStart === el.selectionEnd
    const plain = !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey
    const index = order.indexOf(id)
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    } else if (e.key === 'Escape') {
      if (props.onEscape) {
        e.preventDefault()
        props.onEscape()
      } else {
        el.blur()
      }
    } else if (e.key === 'ArrowUp' && plain && collapsed && !el.value.slice(0, el.selectionStart).includes('\n')) {
      // The first line: the caret goes to the field above, or edits the last message.
      if (index > 0) {
        e.preventDefault()
        focusField(order[index - 1], 'end')
      } else if (empty && props.onEditLast?.()) {
        e.preventDefault()
      }
    } else if (e.key === 'ArrowDown' && plain && collapsed && !el.value.slice(el.selectionEnd).includes('\n') && index < order.length - 1) {
      e.preventDefault()
      focusField(order[index + 1], 'start')
    } else if (e.key === 'Backspace' && id !== MAIN && el.value === '') {
      // Backspace in an empty reply field removes its quote.
      e.preventDefault()
      removeReply(id)
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = [...e.clipboardData.files]
    if (files.length === 0) return
    e.preventDefault()
    void upload(files)
  }

  function onChange(text: string) {
    props.onInput?.(text)
  }

  return (
    <div className={cn('relative shrink-0 px-3 pb-3', props.className)}>
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          setDragOver(false)
          if (!e.dataTransfer.files.length) return
          // The column also takes drops: the prevented default tells it that this composer took the files.
          e.preventDefault()
          void upload([...e.dataTransfer.files])
        }}
        // Each quote and its reply is a card of its own, above the card of the main field.
        className="group/composer space-y-1.5"
      >
        {replies.map((r) => (
          <div key={r.id} className={cn(CARD, 'pt-2')}>
            <QuoteCard quote={r.quote} onRemove={() => removeReply(r.id)} />
            <ComposerField
              accountId={accountId}
              inputRef={fieldRef(r.id)}
              value={r.text}
              onChange={(text) => {
                setReplies((list) => list.map((x) => (x.id === r.id ? { ...x, text } : x)))
                onChange(text)
              }}
              onKeyDown={(e) => onFieldKeyDown(r.id, e)}
              onPaste={onPaste}
              onFocus={props.onFocus}
              onBlur={() => props.onInput?.('')}
              placeholder={`Reply to ${r.quote.sender}`}
            />
          </div>
        ))}
        <div className={cn(CARD, dragOver && 'border-sky-400/60 bg-sky-400/5')}>
          {props.topicInput && (
            <input
              ref={props.topicInput.ref}
              value={props.topicInput.value}
              onChange={(e) => props.topicInput!.onChange(e.target.value)}
              onFocus={props.onFocus}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  focusField(order[0], 'end')
                }
              }}
              placeholder="Topic"
              spellCheck={false}
              className="block w-full border-b border-white/5 bg-transparent px-3 pt-2 pb-1.5 text-[0.75rem] font-medium outline-none placeholder:text-muted-foreground/70"
            />
          )}
          <div className="flex items-end">
            <ComposerField
              accountId={accountId}
              inputRef={mainRef}
              mainField
              value={content}
              onChange={(text) => {
                setContent(text)
                onChange(text)
              }}
              onKeyDown={(e) => onFieldKeyDown(MAIN, e)}
              onPaste={onPaste}
              onFocus={props.onFocus}
              onBlur={() => props.onInput?.('')}
              placeholder={replies.length > 0 ? 'Add more' : props.placeholder}
            />
            <button
              type="button"
              aria-label="Attach files"
              title="Attach files"
              onClick={() => fileRef.current?.click()}
              className={cn(
                'm-1 rounded-md p-1.5 text-muted-foreground transition-opacity group-focus-within/composer:opacity-100 group-hover/composer:opacity-100 hover:bg-accent hover:text-foreground',
                !mobile && 'opacity-0',
              )}
            >
              <Paperclip className="size-3.5" />
            </button>
            {mobile && (
              <button
                type="button"
                aria-label="Send"
                // Keep the keyboard open: the press must not take focus from the text field.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => void send()}
                disabled={empty || uploading}
                className="m-1 ml-0 rounded-full bg-foreground p-1.5 text-background transition-opacity disabled:opacity-30"
              >
                <ArrowUp className="size-4" />
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                void upload([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
          </div>
          {attachments.length > 0 && <AttachmentTray accountId={accountId} attachments={attachments} onRemove={removeAttachment} />}
        </div>
      </div>
    </div>
  )
}

/** One card of the composer: a quote with its reply, or the main field. */
const CARD = 'rounded-lg border bg-input/30 transition-colors focus-within:border-white/20 focus-within:bg-input/50'

/** A quoted message above its reply field. */
function QuoteCard(props: { quote: Quote; onRemove: () => void }) {
  return (
    <div className="group/quote relative mx-3 mb-0.5 border-l-2 border-foreground/20 pr-6 pl-2.5">
      <div className="text-[0.6875rem] font-medium text-muted-foreground">{props.quote.sender}</div>
      <div className="line-clamp-3 text-[0.75rem] whitespace-pre-line text-muted-foreground/80">{props.quote.excerpt}</div>
      <button
        type="button"
        aria-label={`Remove quote of ${props.quote.sender}`}
        // Keep focus in the text field.
        onMouseDown={(e) => e.preventDefault()}
        onClick={props.onRemove}
        className="absolute top-0 right-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover/quote:opacity-100 hover:text-foreground focus-visible:opacity-100 max-md:opacity-100"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

/**
 * One text field of the composer, with its own suggestion list. Keys that the
 * suggestion list does not take go to `onKeyDown`.
 */
function ComposerField(props: {
  accountId: string
  inputRef: (el: HTMLTextAreaElement | null) => void
  /** The main field: other code finds it by its `data-composer` attribute. */
  mainField?: boolean
  value: string
  onChange: (value: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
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
      inputRef(el)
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
        className="block max-h-[220px] w-full resize-none bg-transparent px-3 py-2 text-[0.8125rem] leading-5 outline-none select-text placeholder:text-muted-foreground/70"
      />
    </div>
  )
}

function revokePreview(a: Attachment) {
  if (a.preview) URL.revokeObjectURL(a.preview)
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
