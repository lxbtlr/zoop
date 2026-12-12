import type { Narrow } from '@/zulip/types'

/**
 * Operators that the search box understands, with their aliases. `stream`
 * is the legacy name of `channel`; all supported servers accept it.
 */
const OPERATORS: Record<string, string> = {
  channel: 'stream',
  stream: 'stream',
  topic: 'topic',
  subject: 'topic',
  sender: 'sender',
  from: 'sender',
  dm: 'dm',
  'pm-with': 'dm',
  has: 'has',
  is: 'is',
  near: 'near',
  id: 'id',
}

/**
 * Parses a search query in Zulip's syntax into a narrow. `op:operand` and
 * `-op:operand` become operators, quoted operands may contain spaces, and
 * the remaining words become a full-text search.
 */
export function parseSearch(query: string, self: { id: number; email: string }): Narrow {
  const narrow: Narrow = []
  const words: string[] = []
  const tokens = query.match(/-?[\w-]+:(?:"[^"]*"|\S+)|"[^"]*"|\S+/g) ?? []

  for (const token of tokens) {
    const m = /^(-?)([\w-]+):(.+)$/.exec(token)
    const operator = m && OPERATORS[m[2].toLowerCase()]
    if (!m || !operator) {
      words.push(token.replace(/^"|"$/g, ''))
      continue
    }
    let operand: string | number = m[3].replace(/^"|"$/g, '')
    if ((operator === 'sender' || operator === 'dm') && operand === 'me') operand = self.email
    if (operator === 'near' || operator === 'id') operand = Number(operand)
    narrow.push({ operator, operand, negated: m[1] === '-' })
  }
  if (words.length) narrow.push({ operator: 'search', operand: words.join(' ') })
  return narrow
}
