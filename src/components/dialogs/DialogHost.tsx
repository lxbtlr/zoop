import { Hash, Loader2, Lock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { loadEmoji, searchEmoji, type EmojiEntry } from '@/state/emoji'
import { useApp } from '@/state/store'
import { cancelDialog, settleDialog, useDialog, type DialogRequest } from './ui'

/** Renders the dialog that an action awaits, if any. */
export function DialogHost() {
  const request = useDialog((s) => s.request)
  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && cancelDialog()}>
      {request && <DialogBody request={request} />}
    </Dialog>
  )
}

function DialogBody({ request }: { request: DialogRequest }) {
  switch (request.type) {
    case 'prompt':
      return <PromptDialog request={request} />
    case 'confirm':
      return (
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            {request.description && <DialogDescription>{request.description}</DialogDescription>}
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={cancelDialog}>
              Cancel
            </Button>
            <Button autoFocus variant={request.destructive ? 'destructive' : 'default'} onClick={() => settleDialog(true)}>
              {request.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      )
    case 'emoji':
      return <EmojiDialog accountId={request.accountId} />
    case 'move':
      return <MoveDialog request={request} />
  }
}

function PromptDialog({ request }: { request: Extract<DialogRequest, { type: 'prompt' }> }) {
  const [value, setValue] = useState(request.initial)
  const [loading, setLoading] = useState(!!request.load)
  const fieldRef = useRef<HTMLTextAreaElement & HTMLInputElement>(null)

  useEffect(() => {
    if (!request.load) return
    let live = true
    request
      .load()
      .then((v) => live && setValue(v))
      .catch(() => {})
      .finally(() => {
        if (!live) return
        setLoading(false)
        requestAnimationFrame(() => fieldRef.current?.focus())
      })
    return () => {
      live = false
    }
  }, [request])

  const submit = () => !loading && settleDialog(value)
  const fieldClass = 'w-full rounded-lg border bg-input/30 px-3 py-2 text-[0.8125rem] outline-none focus:border-foreground/20 select-text'

  return (
    <DialogContent className={request.multiline ? 'sm:max-w-xl' : 'sm:max-w-md'}>
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
        {request.description && <DialogDescription>{request.description}</DialogDescription>}
      </DialogHeader>
      {loading ? (
        <div className="flex h-24 items-center justify-center text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
        </div>
      ) : request.multiline ? (
        <textarea
          ref={fieldRef}
          autoFocus
          rows={8}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              submit()
            }
          }}
          className={cn(fieldClass, 'resize-y font-mono text-[0.75rem] leading-5')}
        />
      ) : (
        <Input
          ref={fieldRef}
          autoFocus
          value={value}
          placeholder={request.placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
          }}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      <DialogFooter>
        {request.multiline && <span className="mr-auto self-center text-xs text-muted-foreground">⌘↵ to save</span>}
        <Button variant="ghost" onClick={cancelDialog}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={loading}>
          {request.submitLabel}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

const PICKER_LIMIT = 96

function EmojiDialog({ accountId }: { accountId: string }) {
  const [all, setAll] = useState<EmojiEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  useEffect(() => {
    void loadEmoji(accountId).then(setAll)
  }, [accountId])

  const results = useMemo(() => (all ? searchEmoji(all, query, PICKER_LIMIT) : []), [all, query])
  const pick = (e: EmojiEntry | undefined) => e && settleDialog(e)

  return (
    <DialogContent className="gap-3 p-3 sm:max-w-md" showCloseButton={false}>
      <DialogTitle className="sr-only">Add reaction</DialogTitle>
      <Input
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIndex(0)
        }}
        onKeyDown={(e) => {
          const cols = 8
          const move = (d: number) => {
            e.preventDefault()
            setIndex((i) => Math.max(0, Math.min(results.length - 1, i + d)))
          }
          if (e.key === 'ArrowRight') move(1)
          else if (e.key === 'ArrowLeft') move(-1)
          else if (e.key === 'ArrowDown') move(cols)
          else if (e.key === 'ArrowUp') move(-cols)
          else if (e.key === 'Enter') {
            e.preventDefault()
            pick(results[index])
          }
        }}
        placeholder="Search emoji"
      />
      <div className="grid h-72 grid-cols-8 content-start gap-0.5 overflow-y-auto">
        {!all && (
          <div className="col-span-8 flex justify-center py-8 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
          </div>
        )}
        {results.map((e, i) => (
          <button
            key={`${e.type}:${e.code}`}
            title={`:${e.name}:`}
            onClick={() => pick(e)}
            onMouseEnter={() => setIndex(i)}
            className={cn('flex aspect-square items-center justify-center rounded-md text-[1.375rem]', i === index && 'bg-accent')}
          >
            {e.imageUrl ? <img src={e.imageUrl} alt="" className="size-6 object-contain" /> : e.glyph}
          </button>
        ))}
      </div>
      <div className="h-4 truncate px-1 text-xs text-muted-foreground">{results[index] && `:${results[index].name}:`}</div>
    </DialogContent>
  )
}

function MoveDialog({ request }: { request: Extract<DialogRequest, { type: 'move' }> }) {
  const subs = useApp((s) => s.sessions[request.accountId]?.subscriptions)
  const [streamId, setStreamId] = useState(request.streamId)
  const [topic, setTopic] = useState(request.topic)
  const channels = useMemo(
    () =>
      Object.values(subs ?? {})
        .filter((c) => !request.channels || request.channels.includes(c.stream_id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [subs, request.channels],
  )
  const submit = () => topic.trim() && settleDialog({ streamId, topic: topic.trim() })

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{request.title ?? 'Move topic'}</DialogTitle>
        <DialogDescription>{request.description ?? `All messages of “${request.topic}” move.`}</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label>Channel</Label>
        <div className="max-h-48 space-y-px overflow-y-auto rounded-lg border p-1">
          {channels.map((c) => {
            const Icon = c.invite_only ? Lock : Hash
            return (
              <button
                key={c.stream_id}
                onClick={() => setStreamId(c.stream_id)}
                className={cn(
                  'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[0.8125rem] hover:bg-foreground/5',
                  c.stream_id === streamId && 'bg-foreground/10 font-medium',
                )}
              >
                <Icon className="size-4" style={{ color: c.color }} />
                <span className="truncate">{c.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="move-topic">Topic</Label>
        <Input
          id="move-topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={cancelDialog}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={!topic.trim()}>
          Move
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
