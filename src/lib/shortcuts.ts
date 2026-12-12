import { modKey } from './platform'

/** The app's keyboard shortcuts, for the settings panel. src/hooks/useKeybinds.ts binds them. */
export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: `${modKey}K`, action: 'Command palette: search, actions, go to a view' },
  { keys: `${modKey}F`, action: 'Search messages' },
  { keys: `${modKey}←  ${modKey}→`, action: 'Previous or next column' },
  { keys: `${modKey}⇧←  ${modKey}⇧→`, action: 'Move the focused column (pins it)' },
  { keys: `${modKey}.`, action: 'Collapse the focused column' },
  { keys: `${modKey}⌥↑  ${modKey}⌥↓`, action: 'Previous or next view or channel' },
  { keys: `${modKey}1 … ${modKey}9`, action: 'Switch organization' },
  { keys: `${modKey}\\`, action: 'Show or hide the left sidebar' },
  { keys: `${modKey}⇧\\`, action: 'Show or hide the people list' },
  { keys: `${modKey},`, action: 'Settings' },
  { keys: 'Enter', action: 'Send the message' },
  { keys: '⇧Enter', action: 'New line in the message' },
  { keys: 'Esc', action: 'Leave the composer, close a menu or dialog' },
]
