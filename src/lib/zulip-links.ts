import { openPanel } from '@/components/panels/panel-store'
import { openDm, revealColumn, selectView } from '@/state/actions'
import { topicKey } from '@/state/narrow'
import { streamView, useApp } from '@/state/store'
import { focusColumnComposer } from './column-focus'
import { closeDrawer } from './mobile'

/** Where a link to the Zulip web app points, in Zoop's terms. */
export type ZulipLink =
  | { kind: 'channel'; streamId: number }
  | { kind: 'topic'; streamId: number; topic: string }
  | { kind: 'dm'; userIds: number[] }

/**
 * Decodes a part of a Zulip narrow link. Zulip percent-encodes it and then
 * writes `.` for `%`: `ARIA.20artifacts` is "ARIA artifacts".
 */
export function decodeHashComponent(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\.([0-9A-Fa-f]{2})/g, '%$1'))
  } catch {
    return part
  }
}

/**
 * Reads a link to the organization's web app: `#narrow/channel/10-name`,
 * `…/topic/name`, or `#narrow/dm/1,2-dm`, with the legacy names `stream`,
 * `subject` and `pm-with`. Other links give null.
 */
export function parseZulipLink(href: string, realmUrl: string): ZulipLink | null {
  let url: URL
  try {
    url = new URL(href, realmUrl)
  } catch {
    return null
  }
  if (url.origin !== new URL(realmUrl).origin || !url.hash.startsWith('#narrow/')) return null

  const parts = url.hash.slice('#narrow/'.length).split('/')
  let streamId: number | null = null
  let topic: string | null = null
  let userIds: number[] | null = null
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [operator, operand] = [parts[i], parts[i + 1]]
    if (operator === 'channel' || operator === 'stream') {
      // `10-One-Barrier-After-Another`: the id, then a name for people.
      const id = Number.parseInt(operand, 10)
      if (Number.isFinite(id)) streamId = id
    } else if (operator === 'topic' || operator === 'subject') {
      topic = decodeHashComponent(operand)
    } else if (operator === 'dm' || operator === 'pm-with') {
      // `12,34-group` or `12-ada`: the user ids, then a name for people.
      const ids = operand.split('-')[0].split(',').map(Number)
      if (ids.every(Number.isFinite)) userIds = ids
    }
  }
  if (streamId !== null && topic !== null) return { kind: 'topic', streamId, topic }
  if (streamId !== null) return { kind: 'channel', streamId }
  if (userIds !== null) return { kind: 'dm', userIds }
  return null
}

/** Shows what a Zulip link points to. A channel the user is not subscribed to opens its details. */
export function followZulipLink(accountId: string, link: ZulipLink): void {
  const session = useApp.getState().sessions[accountId]
  if (!session) return
  closeDrawer()
  if (link.kind === 'dm') {
    const key = openDm(accountId, link.userIds.filter((id) => id !== session.userId))
    requestAnimationFrame(() => focusColumnComposer(key))
    return
  }
  if (!session.subscriptions[link.streamId]) {
    openPanel({ kind: 'channel', accountId, streamId: link.streamId })
    return
  }
  selectView(accountId, streamView(link.streamId))
  if (link.kind === 'topic') {
    const key = topicKey(link.topic)
    revealColumn(accountId, key)
    requestAnimationFrame(() => focusColumnComposer(key))
  }
}

/**
 * Click handler for server HTML: links into the organization's web app and
 * @-mentions open in Zoop. Returns true when it handled the click.
 */
export function openZulipTarget(e: React.MouseEvent, accountId: string, realmUrl: string): boolean {
  const target = e.target as HTMLElement
  const mention = target.closest<HTMLElement>('.user-mention[data-user-id]')
  if (mention) {
    const userId = Number(mention.dataset.userId)
    // `*` is the id of wildcard mentions such as @all.
    if (!Number.isFinite(userId)) return false
    e.preventDefault()
    openPanel({ kind: 'user', accountId, userId })
    return true
  }
  const a = target.closest<HTMLAnchorElement>('a[href]')
  const link = a ? parseZulipLink(a.getAttribute('href')!, realmUrl) : null
  if (!link) return false
  e.preventDefault()
  followZulipLink(accountId, link)
  return true
}
