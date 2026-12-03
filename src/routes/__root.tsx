import { useCallback, useEffect, useState } from 'react'
import { Outlet, createRootRoute, useRouter } from '@tanstack/react-router'
import { Crt } from '../crt/Crt'
import { toggleMute } from '../terminal/audio'
import { Boot } from '../terminal/Boot'
import { changeVolume, nextTrack, prevTrack, toggleMusic } from '../terminal/music'
import { MusicWidget } from '../terminal/MusicWidget'
import { goUp } from '../terminal/navigate'
import { StatusBar } from '../terminal/StatusBar'
// Imported for its listeners only: they send the screensaver away.
import '../terminal/tube'

export const Route = createRootRoute({ component: Root })

function Root() {
  const router = useRouter()
  const [booted, setBooted] = useState(false)
  const boot = useCallback(() => setBooted(true), [])

  // Global keys: Escape goes up one level, M mutes, S/N/B and +/- control the
  // music, and the usual keys scroll the page unless a menu or the
  // typing-skip already used them.
  useEffect(() => {
    if (!booted) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      // Typing in a field (the dev panel for the hero text) is not a shortcut.
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'Escape') {
        void goUp(router)
        return
      }
      if (e.key === 'm') {
        toggleMute()
        return
      }
      const music: Record<string, () => void> = {
        s: toggleMusic,
        n: nextTrack,
        b: prevTrack,
        '+': () => changeVolume(0.1),
        // The same key without Shift on a US keyboard.
        '=': () => changeVolume(0.1),
        '-': () => changeVolume(-0.1),
      }
      if (e.key in music) {
        music[e.key]()
        return
      }
      const page = document.querySelector('.crt-source')
      if (!page) return
      const view = page.clientHeight
      const scroll: Record<string, number> = {
        ArrowDown: 80,
        j: 80,
        ArrowUp: -80,
        k: -80,
        PageDown: view * 0.8,
        ' ': view * 0.8,
        PageUp: -view * 0.8,
        Home: -page.scrollHeight,
        End: page.scrollHeight,
      }
      if (e.key in scroll) {
        e.preventDefault()
        page.scrollBy({ top: scroll[e.key] })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [booted, router])

  return (
    <Crt>
      {booted ? (
        <>
          <Outlet />
          {/* After the page, so it is drawn on top. */}
          <MusicWidget />
          {/* Touch devices only. */}
          <StatusBar />
        </>
      ) : (
        <Boot onBoot={boot} />
      )}
    </Crt>
  )
}
