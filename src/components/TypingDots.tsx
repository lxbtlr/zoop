import { cn } from '@/lib/utils'

/** Three dots in a wave: someone is typing. The wave is in index.css (.typing-dot). */
export function TypingDots({ className }: { className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center gap-[3px] pt-1', className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot size-1 rounded-full bg-current" style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </span>
  )
}
