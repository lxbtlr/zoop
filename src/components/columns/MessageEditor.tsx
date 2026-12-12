import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '@/lib/format'
import { stopEdit } from '@/lib/message-edit'
import { isMobileNow, useIsMobile } from '@/lib/mobile'
import { editContent, getRawContent } from '@/state/message-ops'
import type { Message } from '@/zulip/types'
import { Composer } from './Composer'

/**
 * A message in edit: a composer with the message's Markdown source, in
 * place of its content. Enter saves (on a phone, the send button); Escape
 * cancels. Both return the caret to the column's composer.
 */
export function MessageEditor(props: { accountId: string; message: Message }) {
  const { accountId, message } = props
  const [source, setSource] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const mobile = useIsMobile()

  useEffect(() => {
    let live = true
    getRawContent(accountId, message.id)
      .then((text) => live && setSource(text))
      .catch((err) => {
        if (!live) return
        toast.error('Message not loaded for editing', { description: errorText(err) })
        stopEdit()
      })
    return () => {
      live = false
    }
  }, [accountId, message.id])

  const loaded = source !== null
  useEffect(() => {
    if (loaded) root.current?.scrollIntoView({ block: 'nearest' })
  }, [loaded])

  /** Ends the edit. The caret goes back to the column's own composer. */
  function finish() {
    const section = root.current?.closest('section')
    const composer = [...(section?.querySelectorAll<HTMLTextAreaElement>('textarea[data-composer]') ?? [])].find(
      (el) => !root.current?.contains(el),
    )
    stopEdit()
    // On a phone, the caret would open the on-screen keyboard.
    if (!isMobileNow()) composer?.focus()
  }

  async function save(text: string) {
    if (text !== source?.trim()) await editContent(accountId, message.id, text)
    finish()
  }

  return (
    <div ref={root} className="py-1">
      {source === null ? (
        <div className="py-2 text-[0.75rem] text-muted-foreground">Loading…</div>
      ) : (
        <Composer
          accountId={accountId}
          placeholder="Edit message"
          initialContent={source}
          autoFocus
          keepOnSend
          onEscape={finish}
          onSend={save}
          className="px-0 pb-1"
        />
      )}
      <div className="flex items-center gap-2 text-[0.6875rem] text-muted-foreground">
        {!mobile && <span>Enter to save, Esc to cancel</span>}
        <button onClick={finish} className="underline-offset-2 hover:text-foreground hover:underline">
          Cancel
        </button>
      </div>
    </div>
  )
}
