import { Hash, Lock } from 'lucide-react'
import { useMemo } from 'react'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { selectView } from '@/state/actions'
import { setApp, streamUnread, streamView, useApp, useSession, type Account } from '@/state/store'

export function ChannelPicker({ account }: { account: Account }) {
  const open = useApp((s) => s.channelPickerOpen)
  const session = useSession(account.id)
  const subscriptions = session?.subscriptions
  const subs = useMemo(
    () => Object.values(subscriptions ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [subscriptions],
  )

  const setOpen = (value: boolean) => setApp((s) => void (s.channelPickerOpen = value))

  function pick(streamId: number) {
    setOpen(false)
    selectView(account.id, streamView(streamId))
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Go to channel" description="Show the topics of a channel">
      <Command>
      <CommandInput placeholder="Go to channel…" />
      <CommandList>
        <CommandEmpty>No channels found.</CommandEmpty>
        <CommandGroup heading="Channels">
          {subs.map((sub) => {
            const Icon = sub.invite_only ? Lock : Hash
            const unread = streamUnread(session, sub.stream_id)
            return (
              <CommandItem key={sub.stream_id} value={`${sub.name} ${sub.stream_id}`} onSelect={() => pick(sub.stream_id)}>
                <Icon style={{ color: sub.color }} />
                <span className="truncate">{sub.name}</span>
                {unread > 0 && !sub.is_muted && (
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{unread}</span>
                )}
              </CommandItem>
            )
          })}
        </CommandGroup>
      </CommandList>
      </Command>
    </CommandDialog>
  )
}
