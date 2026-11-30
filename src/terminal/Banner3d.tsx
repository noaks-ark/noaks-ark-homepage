import { useEffect, useRef, useState } from 'react'
import fontUrl from '../fonts/another_danger.json?url'
import { Banner } from './Banner'
import type { HeroScene } from './heroScene'
import { Reveal } from './Screen'

/** Same breakpoint as the Mobile section of theme.css. */
const NARROW = '(max-width: 700px)'

/**
 * The page's <h1> as 3D text that tilts towards the pointer. On a narrow
 * screen the words stack, one per line.
 *
 * three.js loads in its own chunk. If it fails to load, or WebGL is not
 * available, the block-letter Banner takes over.
 */
export function Banner3d({ text, label = text }: { text: string; label?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const narrow = window.matchMedia(NARROW)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const coarse = window.matchMedia('(hover: none) and (pointer: coarse)')
    const linesOf = () => (narrow.matches ? text.split(' ') : [text])

    let scene: HeroScene | null = null
    let tilt = { yaw: 5.5, up: 2.5, down: 5 }
    const events = new AbortController()
    const { signal } = events
    const sizes = new ResizeObserver(() => scene?.resize())

    import('./heroScene')
      .then(async (module) => {
        tilt = module.TILT
        return module.createHeroScene(canvas, fontUrl, linesOf())
      })
      .then((created) => {
        if (signal.aborted) return created?.destroy()
        if (!created) return setFailed(true)
        scene = created
        sizes.observe(canvas)
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true)
      })

    narrow.addEventListener('change', () => scene?.setLines(linesOf()), { signal })
    still.addEventListener('change', () => still.matches && scene?.setTarget(0, 0), { signal })
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!scene || still.matches || coarse.matches || e.pointerType === 'touch') return
        // -1 to 1 from the middle of the window.
        const x = (e.clientX / window.innerWidth) * 2 - 1
        const y = (e.clientY / window.innerHeight) * 2 - 1
        const rad = Math.PI / 180
        scene.setTarget(x * tilt.yaw * rad, y * (y < 0 ? tilt.up : tilt.down) * rad)
      },
      { signal, passive: true },
    )

    return () => {
      events.abort()
      sizes.disconnect()
      scene?.destroy()
    }
  }, [text])

  if (failed) return <Banner text={text} label={label} />

  return (
    <h1 className="banner3d" aria-label={label}>
      <Reveal className="banner3d-row" delay={70}>
        <canvas ref={canvasRef} />
      </Reveal>
    </h1>
  )
}
