// Tracks when the user last used the app, for presence ("active" or "idle").

let lastInput = Date.now()
let inputSinceReport = false

function onInput() {
  lastInput = Date.now()
  inputSinceReport = true
}

for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel'] as const) {
  window.addEventListener(type, onInput, { passive: true, capture: true })
}

/** True when the window has focus and the user used it within `withinMs`. */
export function isActive(withinMs: number): boolean {
  return document.hasFocus() && Date.now() - lastInput < withinMs
}

/** True when the user used the app since the last call. */
export function takeInputFlag(): boolean {
  const had = inputSinceReport
  inputSinceReport = false
  return had
}
