import { ArrowUp, LineSquiggle, Paperclip } from 'lucide-react'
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
import { useApp, type DraftAttachment } from '@/state/store'
import { getDraft, updateDraft } from '@/state/drafts'
import { attachmentLink, isImageName, type Attachment } from '@/lib/attachments'
import { AttachmentTray } from './ComposerAttachments'

const MAX_COMPOSER_HEIGHT = 220

/** Milliseconds of no typing before a draft saves. */
const DRAFT_SAVE_DELAY_MS = 300

/** Makes the ids of attachments in all composers. */
let nextAttachmentId = 0

/**
 * Message input. Enter sends, Shift+Enter adds a line, Escape leaves.
 * Typing @, # or : shows suggestions. Pasted or dropped files upload at once
 * and show as tiles below the text; their links go into the message when it sends.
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
  const [content, setContent] = useState(() => (draftKey ? getDraft(accountId, draftKey)?.content : undefined) ?? props.initialContent ?? '')
  const [attachments, setAttachments] = useState<Attachment[]>(() =>
    ((draftKey ? getDraft(accountId, draftKey)?.attachments : undefined) ?? []).map((upload) => ({
      id: ++nextAttachmentId,
      name: upload.filename,
      image: isImageName(upload.filename),
      upload,
    })),
  )
  const uploading = attachments.some((a) => !a.upload)
  const uploaded = useMemo(() => attachments.flatMap((a) => (a.upload ? [a.upload] : [])), [attachments])
  const [dragOver, setDragOver] = useState(false)
  const textRef = useRef<HTMLTextAreaElement | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const ac = useAutocomplete(accountId)

  const { ref } = props
  const setRefs = useCallback(
    (el: HTMLTextAreaElement | null) => {
      textRef.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) (ref as React.RefObject<HTMLTextAreaElement | null>).current = el
    },
    [ref],
  )

  const { columnKey } = props
  useEffect(() => {
    if (!columnKey) return
    return registerComposer(columnKey, (text) =>
      setContent((c) => (c && !c.endsWith('\n') ? `${c}\n${text}` : c + text)),
    )
  }, [columnKey])

  // The draft saves when typing pauses, and when the composer goes away
  // (a view switch) with a save still waiting. Only finished uploads save.
  const unsaved = useRef<{ content: string; attachments: DraftAttachment[] } | null>(null)
  useEffect(() => {
    if (!draftKey) return
    const draft = { content, attachments: uploaded }
    unsaved.current = draft
    const timer = setTimeout(() => {
      updateDraft(accountId, draftKey, draft)
      unsaved.current = null
    }, DRAFT_SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [accountId, draftKey, content, uploaded])
  useEffect(() => {
    if (!draftKey) return
    const pending = unsaved
    return () => {
      if (pending.current !== null) updateDraft(accountId, draftKey, pending.current)
    }
  }, [accountId, draftKey])

  // Local previews of pasted images go away with the composer.
  const current = useRef(attachments)
  current.current = attachments
  useEffect(() => () => current.current.forEach(revokePreview), [])

  const { autoFocus } = props
  useEffect(() => {
    const el = textRef.current
    if (!autoFocus || !el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [autoFocus])

  // Grow with the content, up to a limit.
  useEffect(() => {
    const el = textRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT)}px`
  }, [content])

  /** Replaces `start..end` of the content with `text` and moves the caret after it. */
  function replaceRange(start: number, end: number, text: string) {
    setContent((c) => c.slice(0, start) + text + c.slice(end))
    requestAnimationFrame(() => {
      const el = textRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(start + text.length, start + text.length)
    })
  }

  function accept(s: Suggestion) {
    if (!ac.trigger) return
    const caret = textRef.current?.selectionStart ?? content.length
    replaceRange(ac.trigger.start, caret, s.insert)
    ac.dismiss()
  }

  async function upload(files: File[]) {
    const client = clientFor(accountId)
    if (!client || files.length === 0) return
    ac.dismiss()
    const added = files.map((file): Attachment => {
      const image = file.type.startsWith('image/')
      return { id: ++nextAttachmentId, name: file.name, image, preview: image ? URL.createObjectURL(file) : undefined }
    })
    setAttachments((list) => [...list, ...added])
    await Promise.all(
      added.map(async (a, i) => {
        try {
          const upload = await client.uploadFile(files[i])
          setAttachments((list) => list.map((x) => (x.id === a.id ? { ...x, upload } : x)))
        } catch (err) {
          removeAttachment(a)
          toast.error(`Upload of ${a.name} failed`, { description: err instanceof Error ? err.message : String(err) })
        }
      }),
    )
  }

  function removeAttachment(a: Attachment) {
    revokePreview(a)
    setAttachments((list) => list.filter((x) => x.id !== a.id))
  }

  async function send() {
    const text = [content.trim(), ...uploaded.map(attachmentLink)].filter(Boolean).join('\n')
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
    // once too; a failed send puts the text back.
    const typed = content.trim()
    const sent = attachments
    setContent('')
    setAttachments([])
    props.onInput?.('')
    try {
      await props.onSend(text)
      sent.forEach(revokePreview)
    } catch (err) {
      setContent((c) => (c && typed ? `${typed}\n${c}` : c || typed))
      setAttachments((list) => [...sent, ...list])
      toast.error('Message not sent', { description: err instanceof Error ? err.message : String(err) })
    }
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
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    } else if (e.key === 'Escape') {
      if (props.onEscape) {
        e.preventDefault()
        props.onEscape()
      } else {
        e.currentTarget.blur()
      }
    } else if (e.key === 'ArrowUp' && !content && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && props.onEditLast?.()) {
      e.preventDefault()
    }
  }

  return (
    <div className={cn('relative shrink-0 px-3 pb-3', props.className)}>
      <div className="relative">
      {ac.items.length > 0 && (
        <SuggestionList items={ac.items} index={ac.index} onPick={accept} onHover={ac.setIndex} />
      )}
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
          e.preventDefault()
          void upload([...e.dataTransfer.files])
        }}
        className={cn(
          'group/composer rounded-lg border bg-input/30 transition-colors focus-within:border-white/20 focus-within:bg-input/50',
          dragOver && 'border-sky-400/60 bg-sky-400/5',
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
            className="block w-full border-b border-white/5 bg-transparent px-3 pt-2 pb-1.5 text-[0.75rem] font-medium outline-none placeholder:text-muted-foreground/70"
          />
        )}
        <div className="flex items-end">
          <textarea
            ref={setRefs}
            data-composer
            rows={1}
            value={content}
            onChange={(e) => {
              setContent(e.target.value)
              ac.update(e.target.value, e.target.selectionStart)
              props.onInput?.(e.target.value)
            }}
            onSelect={(e) => ac.update(e.currentTarget.value, e.currentTarget.selectionStart)}
            onBlur={() => {
              setTimeout(ac.dismiss, 100)
              props.onInput?.('')
            }}
            onFocus={props.onFocus}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              const files = [...e.clipboardData.files]
              if (files.length === 0) return
              e.preventDefault()
              void upload(files)
            }}
            placeholder={props.placeholder}
            className="block max-h-[220px] min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-[0.8125rem] leading-5 outline-none select-text placeholder:text-muted-foreground/70"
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
              disabled={(!content.trim() && attachments.length === 0) || uploading}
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
