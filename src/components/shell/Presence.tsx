import { cn } from '@/lib/utils'
import { glyphForCode } from '@/state/emoji'
import { presenceOf, useApp } from '@/state/store'

/**
 * A user's presence: a green dot when active, a hollow amber dot when idle,
 * a hollow gray dot when offline. Bots have no presence and show nothing.
 */
export function PresenceDot(props: { accountId: string; userId: number; className?: string }) {
  const state = useApp((s) => {
    const session = s.sessions[props.accountId]
    return session?.users[props.userId]?.is_bot ? null : presenceOf(session, props.userId)
  })
  if (!state) return null
  return (
    <span
      role="img"
      aria-label={state}
      title={state === 'active' ? 'Active' : state === 'idle' ? 'Idle' : 'Offline'}
      className={cn(
        'inline-block size-2 shrink-0 rounded-full border-[1.5px]',
        state === 'active' && 'border-emerald-500 bg-emerald-500',
        state === 'idle' && 'border-amber-400 bg-transparent',
        state === 'offline' && 'border-muted-foreground/50 bg-transparent',
        props.className,
      )}
    />
  )
}

/** A user's status emoji, with the status text as its tooltip. Nothing when unset. */
export function StatusEmoji(props: { accountId: string; userId: number; className?: string }) {
  const status = useApp((s) => s.sessions[props.accountId]?.userStatus[props.userId])
  const realmEmoji = useApp((s) => s.sessions[props.accountId]?.realmEmoji)
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === props.accountId)?.realmUrl ?? '')
  if (!status?.emoji_code && !status?.status_text) return null

  const custom = status.reaction_type === 'realm_emoji' && status.emoji_code ? realmEmoji?.[status.emoji_code] : undefined
  const glyph = status.reaction_type === 'unicode_emoji' && status.emoji_code ? glyphForCode(status.emoji_code) : undefined
  return (
    <span
      title={status.status_text || undefined}
      className={cn('inline-flex size-[15px] shrink-0 items-center justify-center text-[0.8125rem] leading-none', props.className)}
    >
      {custom ? (
        <img src={new URL(custom.source_url, realmUrl).toString()} alt="" className="size-full object-contain" />
      ) : (
        (glyph ?? (status.status_text ? '💬' : null))
      )}
    </span>
  )
}
