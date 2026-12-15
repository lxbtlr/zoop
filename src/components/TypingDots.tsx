import { cn } from '@/lib/utils'

/** Three bouncing dots: someone is typing. */
export function TypingDots({ className }: { className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center gap-0.5', className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1 animate-bounce rounded-full bg-current" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </span>
  )
}
