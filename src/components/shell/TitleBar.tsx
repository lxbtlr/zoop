import { PanelLeft, PanelRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { isMac, modKey } from '@/lib/platform'
import { platform } from '@/platform'
import { setApp, useApp } from '@/state/store'

/** Width that the macOS traffic lights occupy, from the left window edge. Browsers have none. */
const TRAFFIC_LIGHT_INSET = isMac && platform.kind === 'desktop' ? 88 : 8

export function TitleBar({ children }: { children?: ReactNode }) {
  const leftOpen = useApp((s) => s.leftSidebarOpen)
  const rightOpen = useApp((s) => s.rightSidebarOpen)

  return (
    <header
      // `deep`: the whole subtree drags the window, except buttons and other controls.
      data-tauri-drag-region="deep"
      className="flex h-11 shrink-0 items-center gap-1 pr-2"
      style={{ paddingLeft: TRAFFIC_LIGHT_INSET }}
    >
      <ChromeButton
        label="Toggle sidebar"
        shortcut={`${modKey}\\`}
        active={leftOpen}
        onClick={() => setApp((s) => void (s.leftSidebarOpen = !s.leftSidebarOpen))}
      >
        <PanelLeft />
      </ChromeButton>

      <div className="flex min-w-0 flex-1 items-center gap-2 px-2">
        {children}
      </div>

      <ChromeButton
        label="Toggle people"
        shortcut={`${modKey}⇧\\`}
        active={rightOpen}
        onClick={() => setApp((s) => void (s.rightSidebarOpen = !s.rightSidebarOpen))}
      >
        <PanelRight />
      </ChromeButton>
    </header>
  )
}

function ChromeButton(props: {
  label: string
  shortcut?: string
  active?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={props.label}
          onClick={props.onClick}
          className={cn('text-muted-foreground', props.active && 'text-foreground')}
        >
          {props.children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {props.label}
        {props.shortcut && <span className="ml-2 text-muted-foreground">{props.shortcut}</span>}
      </TooltipContent>
    </Tooltip>
  )
}
