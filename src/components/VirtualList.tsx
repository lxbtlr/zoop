import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * A scrolling list of fixed-height rows that renders only the rows in view,
 * plus `overscan` rows above and below. It renders again only when the
 * first visible row changes, not on each scroll event.
 */
export function VirtualList<T>(props: {
  items: readonly T[]
  rowHeight: number
  getKey: (item: T) => string | number
  renderRow: (item: T) => React.ReactNode
  className?: string
  overscan?: number
}) {
  const { items, rowHeight, overscan = 20 } = props
  const scroller = useRef<HTMLDivElement>(null)
  // The first visible row and the number of rows the viewport holds.
  const [view, setView] = useState({ first: 0, rows: 40 })

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const update = () => {
      const first = Math.floor(el.scrollTop / rowHeight)
      const rows = Math.ceil(el.clientHeight / rowHeight) + 1
      setView((v) => (v.first === first && v.rows === rows ? v : { first, rows }))
    }
    // The observer also fires once at the start, with the first size.
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [rowHeight])

  const start = Math.max(0, view.first - overscan)
  const end = Math.min(items.length, view.first + view.rows + overscan)
  const rows: React.ReactNode[] = []
  for (let i = start; i < end; i++) {
    const item = items[i]
    rows.push(
      <div key={props.getKey(item)} className="absolute inset-x-0" style={{ top: i * rowHeight, height: rowHeight }}>
        {props.renderRow(item)}
      </div>,
    )
  }

  return (
    <div ref={scroller} className={cn('overflow-y-auto', props.className)}>
      <div className="relative" style={{ height: items.length * rowHeight }}>
        {rows}
      </div>
    </div>
  )
}
