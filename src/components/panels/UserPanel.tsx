import { AtSign, Copy, MessageSquare } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { UserAvatar } from '@/components/shell/Identity'
import { PresenceDot, StatusEmoji } from '@/components/shell/Presence'
import { Button } from '@/components/ui/button'
import { focusColumnComposer } from '@/lib/column-focus'
import { insertIntoComposer } from '@/lib/composer-registry'
import { openDm } from '@/state/actions'
import { presenceOf, useApp } from '@/state/store'
import { closePanels } from './panel-store'

const PRESENCE_TEXT = { active: 'Active now', idle: 'Idle', offline: 'Offline' }

/** A person's profile: who they are, whether they are here, their local time. */
export function UserPanel({ accountId, userId }: { accountId: string; userId: number }) {
  const user = useApp((s) => s.sessions[accountId]?.users[userId])
  const session = useApp((s) => s.sessions[accountId])
  const realmUrl = useApp((s) => s.accounts.find((a) => a.id === accountId)?.realmUrl ?? '')
  const focusedColumn = useApp((s) => s.focusedColumn[accountId])
  const localTime = useLocalTime(user?.timezone)

  if (!user || !session) return <p className="p-5 text-muted-foreground">This person is not known.</p>
  const self = userId === session.userId
  const status = session.userStatus[userId]
  const avatar = user.avatar_url ? new URL(user.avatar_url, realmUrl).toString() : null

  return (
    <div className="flex-1 space-y-5 overflow-y-auto p-6">
      <div className="flex items-center gap-4">
        <UserAvatar src={avatar} name={user.full_name} className="size-20 rounded-xl text-xl" />
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-lg font-medium">
            <span className="truncate">{user.full_name}</span>
            <StatusEmoji accountId={accountId} userId={userId} />
          </div>
          {status?.status_text && <div className="text-muted-foreground">{status.status_text}</div>}
          {!user.is_bot && (
            <div className="flex items-center gap-1.5 text-[0.75rem] text-muted-foreground">
              <PresenceDot accountId={accountId} userId={userId} />
              {PRESENCE_TEXT[presenceOf(session, userId)]}
            </div>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-[0.8125rem]">
        <dt className="text-muted-foreground">Email</dt>
        <dd className="truncate select-text">{user.email}</dd>
        {localTime && (
          <>
            <dt className="text-muted-foreground">Local time</dt>
            <dd>{localTime}</dd>
          </>
        )}
        {user.is_bot && (
          <>
            <dt className="text-muted-foreground">Account</dt>
            <dd>Bot</dd>
          </>
        )}
        {user.is_active === false && (
          <>
            <dt className="text-muted-foreground">Account</dt>
            <dd>Deactivated</dd>
          </>
        )}
      </dl>

      <div className="flex flex-wrap gap-2">
        {!self && (
          <Button
            size="sm"
            onClick={() => {
              closePanels()
              const key = openDm(accountId, [userId])
              requestAnimationFrame(() => focusColumnComposer(key))
            }}
          >
            <MessageSquare />
            Message
          </Button>
        )}
        {focusedColumn && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              closePanels()
              if (insertIntoComposer(focusedColumn, `@**${user.full_name}** `)) focusColumnComposer(focusedColumn)
            }}
          >
            <AtSign />
            Mention
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => void navigator.clipboard.writeText(user.email).then(() => toast.success('Copied email address'))}
        >
          <Copy />
          Copy email
        </Button>
      </div>
    </div>
  )
}

/** The current time in a time zone, updated each minute. Null without a valid zone. */
function useLocalTime(timeZone: string | undefined): string | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  if (!timeZone) return null
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', weekday: 'short', timeZone }).format(now)
  } catch {
    return null
  }
}
