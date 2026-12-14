import { setApp, useApp, type Draft } from './store'

// Unsent messages, kept per conversation, so that switching views does not
// lose them. They are part of the saved state and survive a restart.
//
// Draft keys: the conversation key (`t:streamId:topic`, `d:userIds`) for a
// reply, which is the same in every view, and `new:streamId` for a new topic.

/** The draft key of a new topic in a channel. */
export const newTopicDraftKey = (streamId: number) => `new:${streamId}`

export function getDraft(accountId: string, key: string): Draft | undefined {
  return useApp.getState().drafts[accountId]?.[key]
}

const isEmpty = (d: Draft) => !d.content.trim() && !d.topic?.trim() && !d.attachments?.length && !d.replies?.length

const sameAttachments = (a: Draft['attachments'], b: Draft['attachments']) =>
  (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((x, i) => x.url === b?.[i].url)

const sameReplies = (a: Draft['replies'], b: Draft['replies']) =>
  (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((x, i) => x.text === b?.[i].text && x.quote.messageId === b?.[i].quote.messageId)

/** Changes part of a draft. A draft with no content, topic, attachments or replies goes away. */
export function updateDraft(accountId: string, key: string, patch: Partial<Draft>): void {
  const current = getDraft(accountId, key)
  const next: Draft = { content: '', ...current, ...patch }
  if (current && current.content === next.content && current.topic === next.topic && sameAttachments(current.attachments, next.attachments) && sameReplies(current.replies, next.replies)) return
  if (!current && isEmpty(next)) return
  setApp((s) => {
    const byKey = (s.drafts[accountId] ??= {})
    if (isEmpty(next)) delete byKey[key]
    else byKey[key] = next
  })
}

export function deleteDraft(accountId: string, key: string): void {
  if (!getDraft(accountId, key)) return
  setApp((s) => {
    delete s.drafts[accountId]?.[key]
  })
}
