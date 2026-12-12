import { ChannelPicker } from '@/components/ChannelPicker'
import { TopicStrip } from '@/components/columns/TopicStrip'
import { useApp, type Account } from '@/state/store'
import { RealmIcon } from './Identity'
import { LeftSidebar } from './LeftSidebar'
import { RightSidebar } from './RightSidebar'
import { TitleBar } from './TitleBar'

/**
 * Window frame: a title bar across the top, sidebars on the window chrome,
 * and the main content in an inset panel with a border.
 */
export function AppShell({ account }: { account: Account }) {
  const leftOpen = useApp((s) => s.leftSidebarOpen)
  const rightOpen = useApp((s) => s.rightSidebarOpen)

  return (
    <div className="flex h-full flex-col">
      <TitleBar>
        {/* The sidebar shows the organization. Without it, the title bar does. */}
        {!leftOpen && (
          <div data-tauri-drag-region className="flex min-w-0 items-center gap-1.5 text-[13px]">
            <RealmIcon src={account.realmIcon} name={account.realmName} className="size-4 text-[8px]" />
            <span data-tauri-drag-region className="truncate font-medium">
              {account.realmName}
            </span>
          </div>
        )}
      </TitleBar>
      <div className="flex min-h-0 flex-1">
        {leftOpen && <LeftSidebar account={account} />}
        <main className="mx-2 mb-2 min-w-0 flex-1 overflow-hidden rounded-[10px] border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.4)]">
          <TopicStrip account={account} />
        </main>
        {rightOpen && <RightSidebar account={account} />}
      </div>
      <ChannelPicker account={account} />
    </div>
  )
}
