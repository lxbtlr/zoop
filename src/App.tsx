import { useEffect } from 'react'
import { LoginView } from '@/components/login/LoginView'
import { AppShell } from '@/components/shell/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useKeybinds } from '@/hooks/useKeybinds'
import { startDragRegions } from '@/lib/drag-regions'
import { boot } from '@/state/actions'
import { useActiveAccount, useApp } from '@/state/store'

export default function App() {
  const hydrated = useApp((s) => s.hydrated)
  const addingAccount = useApp((s) => s.addingAccount)
  const account = useActiveAccount()

  useEffect(() => {
    boot().catch((err) => console.error('boot failed', err))
  }, [])
  useEffect(startDragRegions, [])
  useKeybinds()

  return (
    <TooltipProvider delayDuration={400}>
      {!hydrated ? (
        <div data-drag className="h-full" />
      ) : !account || addingAccount ? (
        <LoginView />
      ) : (
        <AppShell account={account} />
      )}
      <Toaster theme="dark" position="bottom-right" />
    </TooltipProvider>
  )
}
