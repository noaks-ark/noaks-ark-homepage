import { useEffect } from 'react'
import { powerOn } from '../crt/engine'
import { playBoot, startStatic, unlockAudio } from './audio'
import { Cursor } from './Cursor'
import { startMusic } from './music'

/**
 * First screen after every page load. Browsers block audio until the visitor
 * interacts, so the first key or tap unlocks sound, plays the power-on sound
 * and runs the CRT's power-on sweep.
 */
export function Boot({ onBoot }: { onBoot: () => void }) {
  useEffect(() => {
    const boot = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        // Leave shortcuts like Cmd+R and bare modifier presses alone.
        if (e.metaKey || e.ctrlKey || e.altKey || ['Shift', 'Meta', 'Control', 'Alt', 'Tab'].includes(e.key)) return
        e.preventDefault()
      }
      unlockAudio()
      startMusic()
      playBoot()
      startStatic()
      powerOn()
      onBoot()
    }
    window.addEventListener('keydown', boot)
    // click, the last event of a tap. Booting on pointerdown lets the tap's own
    // click land on the home page that replaces this screen.
    window.addEventListener('click', boot)
    return () => {
      window.removeEventListener('keydown', boot)
      window.removeEventListener('click', boot)
    }
  }, [onBoot])

  return (
    <main className="screen boot">
      <p className="dim">NOAKS ARK TERMINAL</p>
      <p className="dim">SYSTEM READY</p>
      <p>
        <span className="keys-only">PRESS ANY KEY TO BOOT</span>
        <span className="touch-only">TAP TO BOOT</span>
        <Cursor />
      </p>
    </main>
  )
}
