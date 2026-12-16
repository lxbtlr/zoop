import type { LucideIcon } from 'lucide-react'

/** The name of an addon at the top of its card. */
export function AddonHeader({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div className="mb-0.5 flex items-center gap-1.5 text-[0.6875rem] font-medium text-muted-foreground">
      <Icon className="size-3" />
      {label}
    </div>
  )
}
