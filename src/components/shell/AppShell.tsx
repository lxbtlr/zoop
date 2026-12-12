import { CommandPalette } from '@/components/CommandPalette'
import { Strip } from '@/components/columns/Strip'
import { useIsMobile } from '@/lib/mobile'
import { cn } from '@/lib/utils'
import { platform } from '@/platform'
import { useApp, type Account } from '@/state/store'
import { RealmIcon } from './Identity'
import { LeftSidebar } from './LeftSidebar'
import { RightSidebar } from './RightSidebar'
import { MobileShell } from './MobileShell'
import { TitleBar } from './TitleBar'

/**
 * Window frame: sidebars on the window chrome, and the main content in an
 * inset panel with a border. The desktop app has a title bar across the top,
 * for the window controls and for dragging; in a browser, the main panel's
 * header holds the sidebar toggles instead.
 */
export function AppShell({ account }: { account: Account }) {
  const leftOpen = useApp((s) => s.leftSidebarOpen)
  const rightOpen = useApp((s) => s.rightSidebarOpen)
  const mobile = useIsMobile()
  if (mobile) return <MobileShell account={account} />

  return (
    <div className="flex h-full flex-col">
      {platform.kind === 'desktop' && (
        <TitleBar>
          {/* The sidebar shows the organization. Without it, the title bar does. */}
          {!leftOpen && (
            <div className="flex min-w-0 items-center gap-1.5 text-[0.8125rem]">
              <RealmIcon src={account.realmIcon} name={account.realmName} className="size-4 text-[0.5rem]" />
              <span className="truncate font-medium">
                {account.realmName}
              </span>
            </div>
          )}
        </TitleBar>
      )}
      <div className={cn('flex min-h-0 flex-1', platform.kind === 'web' && 'pt-2')}>
        {leftOpen && <LeftSidebar account={account} />}
        <main className="mx-2 mb-2 min-w-0 flex-1 overflow-hidden rounded-xl border bg-background">
          <Strip account={account} />
        </main>
        {rightOpen && <RightSidebar account={account} />}
      </div>
      <CommandPalette account={account} />
    </div>
  )
}
