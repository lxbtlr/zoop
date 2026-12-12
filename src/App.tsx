import { useEffect } from 'react'
import { ContextMenuHost } from '@/components/ContextMenuHost'
import { DialogHost } from '@/components/dialogs/DialogHost'
import { PanelHost } from '@/components/panels/PanelHost'
import { LoginView } from '@/components/login/LoginView'
import { AppShell } from '@/components/shell/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useKeybinds } from '@/hooks/useKeybinds'
import { startBadge } from '@/lib/notifications'
import { boot } from '@/state/actions'
import { useActiveAccount, useApp } from '@/state/store'

export default function App() {
  const hydrated = useApp((s) => s.hydrated)
  const addingAccount = useApp((s) => s.addingAccount)
  const account = useActiveAccount()

  useEffect(() => {
    boot().catch((err) => console.error('boot failed', err))
  }, [])
  useEffect(startBadge, [])
  useKeybinds()

  return (
    <TooltipProvider delayDuration={400}>
      {!hydrated ? (
        <div data-tauri-drag-region className="h-full" />
      ) : !account || addingAccount ? (
        <LoginView />
      ) : (
        <AppShell account={account} />
      )}
      <ContextMenuHost />
      <DialogHost />
      <PanelHost />
      <Toaster theme="dark" position="bottom-right" />
    </TooltipProvider>
  )
}
