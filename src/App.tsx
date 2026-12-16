import { useEffect, useState } from 'react'
import { ContextMenuHost } from '@/components/ContextMenuHost'
import { SelectionReply } from '@/components/SelectionReply'
import { DialogHost } from '@/components/dialogs/DialogHost'
import { ImageViewer } from '@/components/ImageViewer'
import { PanelHost } from '@/components/panels/PanelHost'
import { LoginView } from '@/components/login/LoginView'
import { AppShell } from '@/components/shell/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useKeybinds } from '@/hooks/useKeybinds'
import { useTextScale } from '@/lib/text-scale'
import { useResolvedTheme, useTheme } from '@/lib/theme'
import { useTypeToFocus } from '@/hooks/useTypeToFocus'
import { promptForNotifications } from '@/lib/notification-prompt'
import { startBadge } from '@/lib/notifications'
import { primeSounds } from '@/lib/sounds'
import { boot } from '@/state/actions'
import { useActiveAccount, useApp } from '@/state/store'

export default function App() {
  const hydrated = useApp((s) => s.hydrated)
  const addingAccount = useApp((s) => s.addingAccount)
  const account = useActiveAccount()
  const [bootError, setBootError] = useState<string | null>(null)

  useEffect(() => {
    boot().catch((err) => {
      console.error('boot failed', err)
      setBootError(err instanceof Error ? err.message : String(err))
    })
  }, [])
  useEffect(startBadge, [])
  useEffect(primeSounds, [])
  const signedIn = !!account
  useEffect(() => {
    if (signedIn) void promptForNotifications()
  }, [signedIn])
  useKeybinds()
  useTextScale()
  useTheme()
  const theme = useResolvedTheme()
  useTypeToFocus()

  return (
    <TooltipProvider delayDuration={400}>
      {!hydrated ? (
        <div data-tauri-drag-region className="flex h-full items-center justify-center">
          {bootError && (
            <div className="max-w-md space-y-2 text-center">
              <p className="font-medium">Zoop did not start.</p>
              <p className="text-[0.75rem] break-words text-muted-foreground">{bootError}</p>
              <button onClick={() => window.location.reload()} className="text-[0.75rem] text-muted-foreground underline hover:text-foreground">
                Reload
              </button>
            </div>
          )}
        </div>
      ) :  !account || addingAccount ? (
        <LoginView />
      ) : (
        <AppShell account={account} />
      )}
      <ContextMenuHost />
      <SelectionReply />
      <DialogHost />
      <PanelHost />
      <ImageViewer />
      <Toaster theme={theme} position="bottom-right" />
    </TooltipProvider>
  )
}
