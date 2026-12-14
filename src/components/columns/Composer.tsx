import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Paperclip, Plus, SendHorizontal, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { attachmentLink, isImageName, type Attachment } from '@/lib/attachments'
import { registerComposer } from '@/lib/composer-registry'
import { useIsMobile } from '@/lib/mobile'
import { cn } from '@/lib/utils'
import { clientFor } from '@/state/actions'
import { getDraft, updateDraft } from '@/state/drafts'
import type { DraftAddon, DraftAttachment } from '@/state/store'
import { ADDONS, addonKind, replyState } from './addons'
import type { AddonKind, FieldKeyEvent } from './addons/types'
import { AttachmentTray } from './ComposerAttachments'
import { ComposerField } from './ComposerField'

/** Milliseconds of no typing before a draft saves. */
const DRAFT_SAVE_DELAY_MS = 300

/** Makes the ids of attachments and addons in all composers. */
let nextId = 0

type Addon = DraftAddon & { id: number }

/** One message of a send, and the parts of the composer it holds. */
type Outgoing = { text: string; addonIds: number[]; main: boolean }

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })

/**
 * The messages of a send, in card order. Inline addons next to each other
 * make one message; an exclusive addon makes a message of its own. The main
 * text and the attachments join the last message when it holds inline addons,
 * and make a message of their own when it does not.
 */
function outgoing(addons: Addon[], content: string, uploaded: DraftAttachment[]): Outgoing[] {
  const out: Outgoing[] = []
  let group: Outgoing | null = null
  for (const a of addons) {
    const kind = addonKind(a.kind)
    if (!kind || kind.isEmpty(a.state)) continue
    const text = kind.toMarkdown(a.state)
    if (kind.exclusive) {
      out.push({ text, addonIds: [a.id], main: false })
      group = null
      continue
    }
    if (!group) {
      group = { text: '', addonIds: [], main: false }
      out.push(group)
    }
    group.text = group.text ? `${group.text}\n\n${text}` : text
    group.addonIds.push(a.id)
  }
  const main = [content.trim(), uploaded.map(attachmentLink).join('\n')].filter(Boolean).join('\n\n')
  if (main && group) {
    group.text = `${group.text}\n\n${main}`
    group.main = true
  } else if (main) {
    out.push({ text: main, addonIds: [], main: true })
  }
  return out
}

/**
 * Message input. Enter sends, Shift+Enter adds a line, Escape leaves.
 * Typing @, # or : shows suggestions. Pasted or dropped files upload at once
 * and show as tiles below the text; their links go into the message when it sends.
 *
 * Addons (see addons/types.ts) are cards above the main field: a reply to a
 * quote, a poll, a to-do list. The + button adds them. The grip of a card, or
 * Alt with the up and down arrows, moves it among the others. The up and down
 * arrows move the caret through all fields at their first and last lines.
 * With `topicInput`, a topic field shows above the main field.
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
  /** Keeps the text while `onSend` runs, for an edit: the composer goes away when it succeeds. It offers no addons. */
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
  /** Sends one message. A send with exclusive addons calls it once for each message, in order. */
  onSend: (content: string) => Promise<void>
}) {
  const { accountId, draftKey } = props
  const mobile = useIsMobile()
  const draft = draftKey ? getDraft(accountId, draftKey) : undefined
  const [content, setContent] = useState(() => draft?.content ?? props.initialContent ?? '')
  const [addons, setAddons] = useState<Addon[]>(() =>
    (draft?.addons ?? []).filter((a) => addonKind(a.kind)).map((a) => ({ ...a, id: ++nextId })),
  )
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
  const savedAddons = useMemo(() => addons.map(({ kind, state }) => ({ kind, state })), [addons])
  const messages = useMemo(() => outgoing(addons, content, uploaded), [addons, content, uploaded])
  const empty = !content.trim() && addons.length === 0 && attachments.length === 0
  const [dragOver, setDragOver] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const mainEl = useRef<HTMLTextAreaElement | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  /** The text fields of the composer, in screen order. */
  const fieldEls = () => [...(root.current?.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('[data-field]') ?? [])]

  const { ref } = props
  const mainRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      mainEl.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) (ref as React.RefObject<HTMLTextAreaElement | null>).current = el
    },
    [ref],
  )

  // A new addon takes the caret into its first field after it renders.
  const focusAddon = useRef<number | null>(null)
  useEffect(() => {
    if (focusAddon.current === null) return
    const el = root.current?.querySelector<HTMLTextAreaElement | HTMLInputElement>(`[data-addon-id="${focusAddon.current}"] [data-field]`)
    if (el) focusEl(el, 'end')
    focusAddon.current = null
  }, [addons])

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

  const addAddon = useCallback((kind: string, state: unknown) => {
    const id = ++nextId
    focusAddon.current = id
    setAddons((list) => [...list, { id, kind, state }])
  }, [])

  const { columnKey } = props
  useEffect(() => {
    if (!columnKey) return
    return registerComposer(columnKey, {
      insert: (text) => setContent((c) => (c && !c.endsWith('\n') ? `${c}\n${text}` : c + text)),
      quote: (q) => addAddon('reply', replyState(q)),
      attach: (files) => void upload(files),
    })
  }, [columnKey, addAddon, upload])

  // The draft saves when typing pauses, and when the composer goes away
  // (a view switch) with a save still waiting. Only finished uploads save.
  const unsaved = useRef<{ content: string; attachments: DraftAttachment[]; addons: DraftAddon[] } | null>(null)
  useEffect(() => {
    if (!draftKey) return
    const next = { content, attachments: uploaded, addons: savedAddons }
    unsaved.current = next
    const timer = setTimeout(() => {
      updateDraft(accountId, draftKey, next)
      unsaved.current = null
    }, DRAFT_SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [accountId, draftKey, content, uploaded, savedAddons])
  useEffect(() => {
    if (!draftKey) return
    const pending = unsaved
    return () => {
      if (pending.current !== null) updateDraft(accountId, draftKey, pending.current)
    }
  }, [accountId, draftKey])

  const { autoFocus } = props
  useEffect(() => {
    if (autoFocus && mainEl.current) focusEl(mainEl.current, 'end')
  }, [autoFocus])

  function removeAttachment(a: Attachment) {
    revokePreview(a)
    setAttachments((list) => list.filter((x) => x.id !== a.id))
  }

  function updateAddon(id: number, update: (state: unknown) => unknown) {
    setAddons((list) => list.map((a) => (a.id === id ? { ...a, state: update(a.state) } : a)))
    // An edit in an addon counts as typing.
    props.onInput?.('…')
  }

  /** Removes an addon. The caret goes to the first field after its card. */
  function removeAddon(id: number) {
    const card = root.current?.querySelector(`[data-addon-id="${id}"]`)
    const next = card && fieldEls().find((f) => !card.contains(f) && card.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)
    setAddons((list) => list.filter((a) => a.id !== id))
    requestAnimationFrame(() => next && focusEl(next, 'start'))
  }

  /** Moves the card of an addon one place up or down. The caret stays where it is. */
  function moveAddon(id: number, delta: -1 | 1, el: HTMLTextAreaElement | HTMLInputElement) {
    const from = addons.findIndex((a) => a.id === id)
    const to = from + delta
    if (from < 0 || to < 0 || to >= addons.length) return
    const caret = el.selectionStart ?? 0
    setAddons((list) => arrayMove(list, from, to))
    // A moved node can lose focus.
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onAddonDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    setAddons((list) =>
      arrayMove(
        list,
        list.findIndex((a) => a.id === active.id),
        list.findIndex((a) => a.id === over.id),
      ),
    )
  }

  async function send() {
    if (messages.length === 0 || uploading) return
    if (props.keepOnSend) {
      try {
        for (const m of messages) await props.onSend(m.text)
      } catch (err) {
        toast.error('Message not saved', { description: err instanceof Error ? err.message : String(err) })
      }
      return
    }
    // Each message shows at once as a local echo, so the composer clears at
    // once too; a failed send puts back the parts that did not go.
    const typed = content.trim()
    const sentAddons = addons
    const sentAttachments = attachments
    setContent('')
    setAddons([])
    setAttachments([])
    props.onInput?.('')
    requestAnimationFrame(() => mainEl.current?.focus())
    let sent = 0
    try {
      for (const m of messages) {
        await props.onSend(m.text)
        sent++
      }
      sentAttachments.forEach(revokePreview)
    } catch (err) {
      const left = messages.slice(sent)
      const ids = new Set(left.flatMap((m) => m.addonIds))
      setAddons((list) => [...sentAddons.filter((a) => ids.has(a.id)), ...list])
      if (left.some((m) => m.main)) {
        setContent((c) => (c && typed ? `${typed}\n${c}` : c || typed))
        setAttachments((list) => [...sentAttachments, ...list])
      } else {
        sentAttachments.forEach(revokePreview)
      }
      const title = sent > 0 ? `${sent} of ${messages.length} messages sent` : 'Message not sent'
      toast.error(title, { description: err instanceof Error ? err.message : String(err) })
    }
  }

  /** Keys of a field that its editor or the suggestion list did not take. */
  function onFieldKeyDown(e: FieldKeyEvent) {
    const el = e.currentTarget
    const start = el.selectionStart ?? 0
    const end = el.selectionEnd ?? 0
    const collapsed = start === end
    const plain = !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey
    const card = el.closest<HTMLElement>('[data-addon-id]')
    const fields = fieldEls()
    const index = fields.indexOf(el)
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
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey && card) {
      e.preventDefault()
      moveAddon(Number(card.dataset.addonId), e.key === 'ArrowUp' ? -1 : 1, el)
    } else if (e.key === 'ArrowUp' && plain && collapsed && !el.value.slice(0, start).includes('\n')) {
      // The first line: the caret goes to the field above, or Up edits the last message.
      if (index > 0) {
        e.preventDefault()
        focusEl(fields[index - 1], 'end')
      } else if (empty && props.onEditLast?.()) {
        e.preventDefault()
      }
    } else if (e.key === 'ArrowDown' && plain && collapsed && !el.value.slice(end).includes('\n') && index < fields.length - 1) {
      e.preventDefault()
      focusEl(fields[index + 1], 'start')
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
    const files = [...e.clipboardData.files]
    if (files.length === 0) return
    e.preventDefault()
    void upload(files)
  }

  return (
    <div className={cn('relative shrink-0 px-3 pb-3', props.className)}>
      <div
        ref={root}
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
        // Each addon is a card of its own, above the card of the main field.
        className="group/composer space-y-1.5"
      >
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragEnd={onAddonDragEnd}>
          <SortableContext items={addons.map((a) => a.id)} strategy={verticalListSortingStrategy}>
            {addons.map((a) => {
              const kind = addonKind(a.kind)!
              return (
                <AddonCard key={a.id} id={a.id} label={kind.label} onRemove={() => removeAddon(a.id)}>
                  <kind.Editor
                    accountId={accountId}
                    state={a.state}
                    onChange={(update) => updateAddon(a.id, update)}
                    onRemove={() => removeAddon(a.id)}
                    onFieldKeyDown={onFieldKeyDown}
                    onPaste={onPaste}
                    onFocus={props.onFocus}
                  />
                </AddonCard>
              )
            })}
          </SortableContext>
        </DndContext>
        <div className={cn(CARD, dragOver && 'border-sky-400/60 bg-sky-400/5')}>
          {props.topicInput && (
            <input
              ref={props.topicInput.ref}
              value={props.topicInput.value}
              onChange={(e) => props.topicInput!.onChange(e.target.value)}
              onFocus={props.onFocus}
              onKeyDown={(e) => {
                const first = fieldEls()[0]
                if (e.key === 'Enter' && first) {
                  e.preventDefault()
                  focusEl(first, 'end')
                }
              }}
              placeholder="Topic"
              spellCheck={false}
              className="block w-full border-b border-foreground/5 bg-transparent px-3 pt-2 pb-1.5 text-[0.75rem] font-medium outline-none placeholder:text-muted-foreground/70"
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
                props.onInput?.(text)
              }}
              onKeyDown={onFieldKeyDown}
              onPaste={onPaste}
              onFocus={props.onFocus}
              onBlur={() => props.onInput?.('')}
              placeholder={addons.length > 0 ? 'Add a message' : props.placeholder}
            />
            <div className="m-1 flex shrink-0 items-center gap-0.5">
              {!props.keepOnSend && <AddonMenu hidden={!mobile} onPick={(k) => addAddon(k.kind, k.create!())} />}
              <button
                type="button"
                aria-label="Attach files"
                title="Attach files"
                onClick={() => fileRef.current?.click()}
                className={cn(TOOL_BUTTON, !mobile && 'opacity-0')}
              >
                <Paperclip className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={props.keepOnSend ? 'Save' : 'Send'}
                title={props.keepOnSend ? 'Save' : 'Send'}
                // Keep the keyboard open: the press must not take focus from the text field.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => void send()}
                disabled={messages.length === 0 || uploading}
                className="rounded-md p-1.5 text-muted-foreground/40 transition-colors enabled:bg-foreground enabled:text-background enabled:hover:bg-foreground/85"
              >
                <SendHorizontal className="size-3.5" />
              </button>
            </div>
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

/** One card of the composer: an addon, or the main field. */
const CARD = 'rounded-lg border bg-input/30 transition-colors focus-within:border-foreground/20 focus-within:bg-input/50'

/** A button beside the main field. A hidden one shows when the composer has the pointer or the caret. */
const TOOL_BUTTON =
  'rounded-md p-1.5 text-muted-foreground transition-opacity group-focus-within/composer:opacity-100 group-hover/composer:opacity-100 hover:bg-accent hover:text-foreground data-[state=open]:opacity-100'

/** Puts the caret in a field, at its start or its end. */
function focusEl(el: HTMLTextAreaElement | HTMLInputElement, at: 'start' | 'end') {
  el.focus()
  const pos = at === 'start' ? 0 : el.value.length
  el.setSelectionRange(pos, pos)
}

/** The + button: a list of the addons that the user can add. */
function AddonMenu(props: { hidden: boolean; onPick: (kind: AddonKind) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Add a poll or list" title="Add a poll or list" className={cn(TOOL_BUTTON, props.hidden && 'opacity-0')}>
          <Plus className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="w-60 p-1"
        // The new addon takes the caret; the trigger must not take it back.
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {ADDONS.filter((k) => k.create).map((k) => (
          <button
            key={k.kind}
            type="button"
            onClick={() => {
              setOpen(false)
              props.onPick(k)
            }}
            className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-accent"
          >
            <k.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-[0.8125rem]">{k.label}</span>
              <span className="block text-[0.6875rem] text-muted-foreground">{k.description}</span>
            </span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}

/** The card of an addon: a grip that drags it among the other cards, and a ✕ that removes it. */
function AddonCard(props: { id: number; label: string; onRemove: () => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: props.id })
  return (
    <div
      ref={setNodeRef}
      data-addon-id={props.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(CARD, 'relative flex py-2 pr-8', isDragging && 'z-10 shadow-lg')}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={`Move ${props.label.toLowerCase()}`}
        {...attributes}
        {...listeners}
        className="flex w-6 shrink-0 cursor-grab touch-none justify-center self-start pt-0.5 text-muted-foreground/50 hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical className="size-3" />
      </button>
      <div className="min-w-0 flex-1">{props.children}</div>
      <button
        type="button"
        aria-label={`Remove ${props.label.toLowerCase()}`}
        // Keep focus in the text field.
        onMouseDown={(e) => e.preventDefault()}
        onClick={props.onRemove}
        className="absolute top-1.5 right-1.5 rounded p-0.5 text-muted-foreground hover:text-foreground"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

function revokePreview(a: Attachment) {
  if (a.preview) URL.revokeObjectURL(a.preview)
}
