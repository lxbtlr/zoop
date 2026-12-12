import { create } from 'zustand'

export type SettingsSection = 'notifications' | 'appearance' | 'shortcuts' | 'organizations'

export type ChannelSection = 'general' | 'personal' | 'subscribers' | 'permissions'

export type ChannelFilter = 'not-subscribed' | 'subscribed' | 'all'

/** A view that opens in the centered modal. */
export type Panel =
  | { kind: 'settings'; section: SettingsSection }
  | { kind: 'user'; accountId: string; userId: number }
  | { kind: 'channel'; accountId: string; streamId: number; section?: ChannelSection }
  | { kind: 'channels'; accountId: string; filter: ChannelFilter }

/** Open panels, the last one on top. Back pops one; close clears all. */
export const usePanels = create<{ stack: Panel[] }>(() => ({ stack: [] }))

/** Opens a panel. With `replace`, it takes the place of the top panel. */
export function openPanel(panel: Panel, replace = false): void {
  usePanels.setState(({ stack }) => ({ stack: replace ? [...stack.slice(0, -1), panel] : [...stack, panel] }))
}

export function backPanel(): void {
  usePanels.setState(({ stack }) => ({ stack: stack.slice(0, -1) }))
}

export function closePanels(): void {
  usePanels.setState({ stack: [] })
}
