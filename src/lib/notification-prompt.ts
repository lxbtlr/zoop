import { toast } from 'sonner'
import { platform } from '@/platform'

const PROMPTED_KEY = 'zoop.notifications-prompted'

/**
 * In a browser, offers once to turn on notifications. Browsers ask the user
 * only from a click, so the offer is a toast with a button.
 */
export async function promptForNotifications(): Promise<void> {
  if (platform.kind !== 'web' || localStorage.getItem(PROMPTED_KEY)) return
  if ((await platform.notificationPermission.get()) !== 'default') return
  localStorage.setItem(PROMPTED_KEY, '1')
  toast('Get notified about new messages?', {
    description: 'Notifications show while Zoop is open in a tab. You can change this in Settings.',
    duration: Infinity,
    action: { label: 'Turn on', onClick: () => void platform.notificationPermission.request() },
  })
}
