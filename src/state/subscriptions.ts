import type { Subscription } from '@/zulip/types'

/** Sidebar order: pinned first, then unmuted, then by name. */
export function sortSubscriptions(subs: Record<number, Subscription>): Subscription[] {
  return Object.values(subs).sort(
    (a, b) =>
      Number(b.pin_to_top) - Number(a.pin_to_top) ||
      Number(a.is_muted) - Number(b.is_muted) ||
      a.name.localeCompare(b.name),
  )
}
