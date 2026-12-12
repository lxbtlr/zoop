import { invoke } from '@tauri-apps/api/core'

// Elements with `data-drag` move the window when dragged (see
// src-tauri/src/drag.rs). Interactive elements inside them do not.

const DRAG_SELECTOR = '[data-drag]'
const EXCLUDE_SELECTOR = 'button, a, input, textarea, select, [role="button"], [role="menuitem"], [data-no-drag]'

type Rect = { x: number; y: number; w: number; h: number }

const toRect = (r: DOMRect): Rect => ({ x: r.left, y: r.top, w: r.width, h: r.height })

let last = ''
let scheduled = false

function publish() {
  scheduled = false
  const drag: Rect[] = []
  const exclude: Rect[] = []
  for (const el of document.querySelectorAll<HTMLElement>(DRAG_SELECTOR)) {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    drag.push(toRect(r))
    for (const child of el.querySelectorAll<HTMLElement>(EXCLUDE_SELECTOR)) exclude.push(toRect(child.getBoundingClientRect()))
  }
  const json = JSON.stringify([drag, exclude])
  if (json === last) return
  last = json
  void invoke('set_drag_regions', { drag, exclude }).catch(() => {})
}

function schedule() {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(publish)
}

/** Keeps the native side's drag regions in step with the layout. */
export function startDragRegions(): () => void {
  const mutations = new MutationObserver(schedule)
  mutations.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] })
  window.addEventListener('resize', schedule)
  schedule()
  return () => {
    mutations.disconnect()
    window.removeEventListener('resize', schedule)
  }
}
