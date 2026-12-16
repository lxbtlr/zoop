import { File as FileIcon, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { clientFor } from '@/state/actions'
import type { Attachment } from '@/lib/attachments'

/** The files of a message being written, as tiles below its text. */
export function AttachmentTray(props: { accountId: string; attachments: Attachment[]; onRemove: (a: Attachment) => void }) {
  return (
    <div className="flex flex-wrap gap-2 px-3 pt-1 pb-2.5">
      {props.attachments.map((a) => (
        <AttachmentTile key={a.id} accountId={props.accountId} attachment={a} onRemove={() => props.onRemove(a)} />
      ))}
    </div>
  )
}

function AttachmentTile(props: { accountId: string; attachment: Attachment; onRemove: () => void }) {
  const { accountId, attachment: a } = props
  const [loaded, setLoaded] = useState<string | null>(null)
  const src = a.preview ?? loaded
  const uploadUrl = a.upload?.url

  // An image from a saved draft has no local copy: it loads from the server.
  useEffect(() => {
    const client = clientFor(accountId)
    if (a.preview || !a.image || !uploadUrl || !client) return
    let live = true
    client
      .loadAuthenticated(client.resolveUrl(uploadUrl))
      .then((url) => live && setLoaded(url))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [accountId, a.preview, a.image, uploadUrl])

  return (
    <div className="group/tile relative" title={a.name}>
      {a.image ? (
        src ? (
          <img src={src} alt={a.name} className="size-16 rounded-lg border object-cover" />
        ) : (
          <div className="size-16 rounded-lg border bg-foreground/5" />
        )
      ) : (
        <div className="flex h-16 w-44 items-center gap-2 rounded-lg border bg-foreground/5 px-2.5">
          <FileIcon className="size-5 shrink-0 text-muted-foreground" />
          <span className="truncate text-[0.75rem]">{a.name}</span>
        </div>
      )}
      {!a.upload && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/50">
          <Loader2 className="size-4 animate-spin text-white/80" />
        </div>
      )}
      <button
        type="button"
        aria-label={`Remove ${a.name}`}
        // Keep focus in the text field.
        onMouseDown={(e) => e.preventDefault()}
        onClick={props.onRemove}
        className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-popover text-muted-foreground opacity-0 transition-opacity group-hover/tile:opacity-100 hover:text-foreground focus-visible:opacity-100 max-md:opacity-100"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}
