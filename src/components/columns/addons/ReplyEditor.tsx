import type { Quote } from '@/state/store'
import { ComposerField } from '../ComposerField'
import type { AddonEditorProps } from './types'

export type ReplyState = { quote: Quote; text: string }

/** A quoted message and the reply under it. Backspace in the empty reply removes the quote. */
export function ReplyEditor(props: AddonEditorProps<ReplyState>) {
  const { quote, text } = props.state
  return (
    <>
      <div className="border-l-2 border-foreground/20 pl-2.5">
        <div className="text-[0.6875rem] font-medium text-muted-foreground">{quote.sender}</div>
        <div className="line-clamp-3 text-[0.75rem] whitespace-pre-line text-muted-foreground/80">{quote.excerpt}</div>
      </div>
      <ComposerField
        accountId={props.accountId}
        value={text}
        onChange={(value) => props.onChange((s) => ({ ...s, text: value }))}
        onKeyDown={(e) => {
          if (e.key === 'Backspace' && e.currentTarget.value === '') {
            e.preventDefault()
            props.onRemove()
          } else {
            props.onFieldKeyDown(e)
          }
        }}
        onPaste={props.onPaste}
        onFocus={props.onFocus}
        placeholder={`Reply to ${quote.sender}`}
        className="px-0 pt-1.5 pb-0"
      />
    </>
  )
}
