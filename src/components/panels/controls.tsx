import { Check, ChevronDown, Plus, Users, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { UserAvatar } from '@/components/shell/Identity'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { errorText } from '@/lib/format'
import { cn } from '@/lib/utils'
import { clientFor } from '@/state/actions'
import { optimistic } from '@/state/optimistic'
import { groupLabel, settingMembers, settingValue } from '@/state/permissions'
import { useApp } from '@/state/store'
import type { ChannelGroupSetting, GroupSettingValue } from '@/zulip/types'

/** A compact select. Read-only when `disabled`. */
export function SelectMenu<T extends string | number>(props: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}) {
  const current = props.options.find((o) => o.value === props.value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={props.disabled}
        className="flex h-7 max-w-64 shrink-0 items-center gap-1.5 rounded-md bg-muted px-2.5 text-[0.75rem] disabled:cursor-default disabled:bg-transparent disabled:text-muted-foreground"
      >
        <span className="truncate">{current?.label ?? String(props.value)}</span>
        {!props.disabled && <ChevronDown className="size-3.5 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        {props.options.map((o) => (
          <DropdownMenuItem key={String(o.value)} onSelect={() => o.value !== props.value && props.onChange(o.value)} className="text-[0.8125rem]">
            <Check className={cn('size-3.5', o.value !== props.value && 'invisible')} />
            {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export type PickerItem = { key: string; label: string; detail?: string; avatar?: { src: string | null; name: string }; group?: boolean }

/** Matches a picker renders at most. A search narrows the rest. */
const PICKER_LIMIT = 50
const collator = new Intl.Collator()

/**
 * A searchable list in a popover. Picking an item closes it. The picker
 * filters the items itself and renders only the first matches, because an
 * organization can have tens of thousands of users.
 */
export function Picker(props: { label: string; items: () => PickerItem[]; onPick: (key: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // The items exist only while the picker is open.
  const items = useMemo(() => (open ? props.items() : []), [open, props])
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => item.label.toLowerCase().includes(q) || item.detail?.toLowerCase().includes(q))
  }, [items, query])
  const shown = matches.slice(0, PICKER_LIMIT)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[0.75rem] text-muted-foreground hover:bg-foreground/5 hover:text-foreground">
        <Plus className="size-3.5" />
        {props.label}
      </PopoverTrigger>
      <PopoverContent className="p-0">
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder={props.placeholder ?? 'Search…'} />
          <CommandList>
            <CommandEmpty>No matches.</CommandEmpty>
            {shown.map((item) => (
              <CommandItem
                key={item.key}
                value={item.key}
                onSelect={() => {
                  setOpen(false)
                  setQuery('')
                  props.onPick(item.key)
                }}
                className="text-[0.8125rem]"
              >
                {item.avatar ? (
                  <UserAvatar src={item.avatar.src} name={item.avatar.name} className="size-5 rounded" />
                ) : (
                  item.group && <Users className="size-4 text-muted-foreground" />
                )}
                <span className="truncate">{item.label}</span>
                {item.detail && <span className="ml-auto truncate text-[0.6875rem] text-muted-foreground">{item.detail}</span>}
              </CommandItem>
            ))}
            {matches.length > shown.length && (
              <div className="px-2 py-1.5 text-[0.6875rem] text-muted-foreground">
                {matches.length - shown.length} more. Type to narrow the list.
              </div>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/**
 * A channel permission: the users and groups that hold it, as removable
 * pills, and a picker to add more. Each change saves at once.
 */
export function GroupSettingInput(props: { accountId: string; streamId: number; setting: ChannelGroupSetting; editable: boolean }) {
  const { accountId, streamId, setting, editable } = props
  const session = useApp((s) => s.sessions[accountId])
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === accountId)?.realmUrl ?? '')
  const value = session?.subscriptions[streamId]?.[setting]
  if (!session || value === undefined) return null

  const config = session.org.channelSettingConfig[setting]
  // Before feature level 309, servers accept system groups only.
  const systemOnly = config?.require_system_group || session.featureLevel < 309
  const { users, groups } = settingMembers(session, value)
  const empty = users.length === 0 && groups.length === 0
  // The last holder stays when the setting does not allow "nobody".
  const locked = config?.allow_nobody_group === false && users.length + groups.length <= 1

  const save = (next: GroupSettingValue) => {
    const event = (v: GroupSettingValue) => ({ type: 'stream', op: 'update', stream_id: streamId, property: setting, value: v })
    void optimistic(accountId, event(next), event(value), () =>
      clientFor(accountId)!.updateStream(streamId, { [setting]: { new: next, old: value } }),
    ).catch((err) => toast.error('Permission not saved', { description: errorText(err) }))
  }

  const groupAllowed = (id: number) => {
    const g = session.groups[id]
    if (!g || g.deactivated || g.name === 'role:nobody') return false
    if (!g.is_system_group) return !systemOnly
    if (g.name === 'role:internet') return !!config?.allow_internet_group
    if (g.name === 'role:everyone' && config?.allow_everyone_group === false) return false
    return !config?.allowed_system_groups?.length || config.allowed_system_groups.includes(g.name)
  }
  const options = (): PickerItem[] => [
    ...Object.values(session.groups)
      .filter((g) => groupAllowed(g.id) && !groups.includes(g.id))
      .sort((a, b) => Number(b.is_system_group) - Number(a.is_system_group) || a.name.localeCompare(b.name))
      .map((g) => ({ key: `g${g.id}`, label: groupLabel(g), group: true })),
    ...(systemOnly
      ? []
      : Object.values(session.users)
          .filter((u) => u.is_active !== false && !users.includes(u.user_id))
          .sort((a, b) => collator.compare(a.full_name, b.full_name))
          .map((u) => ({
            key: `u${u.user_id}`,
            label: u.full_name,
            detail: u.email,
            avatar: { src: u.avatar_url ? new URL(u.avatar_url, realmUrl).toString() : null, name: u.full_name },
          }))),
  ]

  const add = (key: string) => {
    const id = Number(key.slice(1))
    // A system-group-only setting holds one group.
    if (systemOnly) save(id)
    else if (key[0] === 'g') save(settingValue(session, users, [...groups, id]))
    else save(settingValue(session, [...users, id], groups))
  }

  const pill = (key: string, label: string, onRemove: () => void) => (
    <span key={key} className="flex h-6 items-center gap-1 rounded-md bg-muted px-2 text-[0.75rem]">
      {label}
      {editable && !locked && !systemOnly && (
        <button aria-label={`Remove ${label}`} onClick={onRemove} className="-mr-1 rounded p-0.5 text-muted-foreground hover:text-foreground">
          <X className="size-3" />
        </button>
      )}
    </span>
  )

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {empty && <span className="text-[0.75rem] text-muted-foreground">Nobody</span>}
      {groups.map((id) =>
        pill(`g${id}`, session.groups[id] ? groupLabel(session.groups[id]) : `Group ${id}`, () =>
          save(settingValue(session, users, groups.filter((g) => g !== id))),
        ),
      )}
      {users.map((id) =>
        pill(`u${id}`, session.users[id]?.full_name ?? `User ${id}`, () =>
          save(settingValue(session, users.filter((u) => u !== id), groups)),
        ),
      )}
      {editable && <Picker label={systemOnly ? 'Change' : 'Add'} items={options} onPick={add} placeholder="Search groups and users…" />}
    </div>
  )
}
