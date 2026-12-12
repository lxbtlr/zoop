import { useState } from 'react'
import { cn } from '@/lib/utils'
import { initials } from '@/lib/format'

/** Square organization icon with an initials fallback. */
export function RealmIcon({ src, name, className }: { src: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn(
        'flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-[5px] bg-indigo-500/80 text-[0.5625rem] font-semibold text-white',
        className,
      )}
    >
      {src && !failed ? (
        <img src={src} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        initials(name)
      )}
    </span>
  )
}

/** Rounded user avatar with an initials fallback. */
export function UserAvatar({ src, name, className }: { src: string | null | undefined; name: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-[0.6875rem] font-medium text-muted-foreground',
        className,
      )}
    >
      {src && !failed ? (
        <img src={src} alt="" className="size-full object-cover" onError={() => setFailed(true)} draggable={false} />
      ) : (
        initials(name)
      )}
    </span>
  )
}
