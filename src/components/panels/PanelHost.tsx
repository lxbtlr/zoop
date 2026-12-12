import { ChevronLeft } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ChannelBrowser } from './ChannelBrowser'
import { ChannelPanel } from './ChannelPanel'
import { backPanel, closePanels, usePanels, type Panel } from './panel-store'
import { SettingsPanel } from './SettingsPanel'
import { UserPanel } from './UserPanel'

/**
 * The centered modal for settings, profiles and channel details. Panels
 * stack: one opened from another gets a back button.
 */
export function PanelHost() {
  const stack = usePanels((s) => s.stack)
  const panel = stack.at(-1)

  return (
    <Dialog open={!!panel} onOpenChange={(open) => !open && closePanels()}>
      {panel && (
        <DialogContent className="flex h-[min(80vh,680px)] w-[min(90vw,768px)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none max-md:h-dvh max-md:w-screen max-md:rounded-none max-md:border-0 max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)]">
          <header className="flex h-11 shrink-0 items-center gap-1 border-b pr-12 pl-3">
            {stack.length > 1 && (
              <button
                aria-label="Back"
                onClick={backPanel}
                className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <ChevronLeft className="size-4" />
              </button>
            )}
            <DialogTitle className="truncate pl-1 text-[0.8125rem] font-medium">{panelTitle(panel)}</DialogTitle>
          </header>
          <div className="flex min-h-0 flex-1 max-md:flex-col">
            <PanelBody panel={panel} />
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}

function panelTitle(panel: Panel): string {
  switch (panel.kind) {
    case 'settings':
      return 'Settings'
    case 'user':
      return 'Profile'
    case 'channel':
      return 'Channel'
    case 'channels':
      return 'Channels'
  }
}

function PanelBody({ panel }: { panel: Panel }) {
  switch (panel.kind) {
    case 'settings':
      return <SettingsPanel section={panel.section} />
    case 'user':
      return <UserPanel accountId={panel.accountId} userId={panel.userId} />
    case 'channel':
      return <ChannelPanel accountId={panel.accountId} streamId={panel.streamId} section={panel.section ?? 'general'} />
    case 'channels':
      return <ChannelBrowser accountId={panel.accountId} filter={panel.filter} />
  }
}

/** Shared layout pieces for panels. */
export function PanelSection(props: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-[0.8125rem] font-medium">{props.title}</h3>
        {props.description && <p className="text-[0.75rem] text-muted-foreground">{props.description}</p>}
      </div>
      <div className="divide-y rounded-lg border">{props.children}</div>
    </section>
  )
}

export function PanelRow(props: { label: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-4 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-[0.8125rem]">{props.label}</div>
        {props.description && <div className="text-[0.75rem] text-muted-foreground">{props.description}</div>}
      </div>
      {props.children}
    </div>
  )
}
