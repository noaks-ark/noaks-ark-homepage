import { wake } from '../crt/engine'

// A key or tap that sends the screensaver away must do nothing else: the
// visitor could not see what it would act on. These listeners are added when
// the module loads, before any component adds its own, so they run first and
// can stop the event there.

function stop(e: Event) {
  e.preventDefault()
  e.stopImmediatePropagation()
}

let swallowClickUntil = 0

function onWake(e: Event) {
  if (e instanceof KeyboardEvent) {
    // Leave shortcuts like Cmd+R and bare modifier presses alone.
    if (e.metaKey || e.ctrlKey || e.altKey || ['Shift', 'Meta', 'Control', 'Alt', 'Tab'].includes(e.key)) return
  }
  if (!wake()) return
  if (e instanceof KeyboardEvent) stop(e)
  // A tap ends with a click, and the click is what activates a link.
  else swallowClickUntil = performance.now() + 1000
}

function onClick(e: Event) {
  if (performance.now() > swallowClickUntil) return
  swallowClickUntil = 0
  stop(e)
}

window.addEventListener('keydown', onWake, true)
window.addEventListener('pointerdown', onWake, true)
window.addEventListener('click', onClick, true)

// In dev, a hot reload runs this file again: remove the old listeners first.
import.meta.hot?.dispose(() => {
  window.removeEventListener('keydown', onWake, true)
  window.removeEventListener('pointerdown', onWake, true)
  window.removeEventListener('click', onClick, true)
})
