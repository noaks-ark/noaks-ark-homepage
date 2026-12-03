import { crtConfig, crtMobile } from './config'
import { liveSources, paint, type LiveSource } from './painter'
import fragSource from './crt.frag.glsl?raw'
import phosphorSource from './phosphor.frag.glsl?raw'

// One fullscreen triangle, no buffers needed.
const vertSource = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

export interface Crt {
  /** Replay the power-on animation. */
  powerOn(): void
  /**
   * Call on a key press or tap. If the screensaver was showing it goes away
   * and this returns true, so the caller can keep that key or tap from doing
   * anything else.
   */
  wake(): boolean
  /** Force a repaint of the DOM on the next frame. */
  invalidate(): void
  destroy(): void
}

let active: Crt | null = null
export const powerOn = () => active?.powerOn()
export const wake = () => active?.wake() ?? false

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'shader compile failed')
  }
  return shader
}

/** Parses a computed colour such as "rgb(11, 15, 16)". */
function cssToRgb(color: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number)
  return [r / 255, g / 255, b / 255]
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/**
 * Mirrors `source` (a live DOM subtree) into `canvas` through the CRT shader.
 * Returns null if WebGL2 is unavailable.
 */
export function createCrt(canvas: HTMLCanvasElement, source: HTMLElement): Crt | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (!gl) return null

  const link = (vert: WebGLShader, frag: string) => {
    const linked = gl.createProgram()!
    gl.attachShader(linked, vert)
    gl.attachShader(linked, compile(gl, gl.FRAGMENT_SHADER, frag))
    gl.linkProgram(linked)
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(linked) ?? 'program link failed')
    }
    return linked
  }
  let program: WebGLProgram
  /** The persistence pass, run before the CRT pass (phosphor.frag.glsl). */
  let phosphor: WebGLProgram
  try {
    const vert = compile(gl, gl.VERTEX_SHADER, vertSource)
    program = link(vert, fragSource)
    phosphor = link(vert, phosphorSource)
  } catch (err) {
    console.error('[crt]', err)
    return null
  }
  // The page is always texture unit 0, the previous trail is unit 1.
  gl.useProgram(phosphor)
  gl.uniform1i(gl.getUniformLocation(phosphor, 'uPage'), 0)
  gl.uniform1i(gl.getUniformLocation(phosphor, 'uPrev'), 1)
  const decayLocation = gl.getUniformLocation(phosphor, 'uDecay')
  gl.useProgram(program)

  const locations = new Map<string, WebGLUniformLocation | null>()
  const loc = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name))
    return locations.get(name)!
  }

  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)

  // The DOM is painted here first, then uploaded as the shader's texture.
  const page = document.createElement('canvas')
  const ctx = page.getContext('2d', { alpha: false })!

  // Videos and the embedded game change every frame. Uploading the whole
  // page for them is slow, so each one is uploaded by itself into `scratch`
  // and copied into its place in the page texture on the GPU.
  const scratch = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, scratch)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  const readBuffer = gl.createFramebuffer()
  const drawBuffer = gl.createFramebuffer()
  let buffersReady = false

  /** Copies each live picture over its rectangle in the page texture. */
  const blitLive = (sources: LiveSource[]) => {
    if (!buffersReady) {
      // The page texture only has storage after its first upload.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readBuffer)
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scratch, 0)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, drawBuffer)
      gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      buffersReady = true
    }
    gl.bindTexture(gl.TEXTURE_2D, scratch)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readBuffer)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, drawBuffer)
    for (const s of sources) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.source)
      } catch {
        continue // a video that is not ready after all
      }
      // Textures are stored bottom row first (UNPACK_FLIP_Y_WEBGL).
      gl.blitFramebuffer(
        0,
        0,
        s.pixelWidth,
        s.pixelHeight,
        Math.round(s.left * dpr),
        Math.round((height - s.top - s.height) * dpr),
        Math.round((s.left + s.width) * dpr),
        Math.round((height - s.top) * dpr),
        gl.COLOR_BUFFER_BIT,
        gl.LINEAR,
      )
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }
  /** When the live pictures were last copied, in ms. */
  let lastLive = 0
  /** Shortest gap between live copies: 60 a second, also on a 120 Hz display. */
  const LIVE_GAP = 15
  /** When a video or the game was last on screen, in ms. */
  let liveSeen = -Infinity

  // Phosphor trails: each frame the persistence pass reads the page and one
  // of these two textures, and writes the other. The CRT pass then shows the
  // one just written.
  const trails = [0, 1].map(() => {
    const trail = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, trail)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return trail
  })
  const trailBuffers = trails.map((trail) => {
    const buffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, trail, 0)
    return buffer
  })
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  /** Which of `trails` holds the newest frame. */
  let newest = 0
  /** The persistence pass runs until this time, in ms. */
  let trailUntil = 0

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const narrow = window.matchMedia('(max-width: 700px)')
  let width = 0
  let height = 0
  let dpr = 1
  let dirty = true
  let background: [number, number, number] = [0, 0, 0]
  let foreground: [number, number, number] = [1, 1, 1]
  let raf = 0
  let lastFrame = 0
  // The page fades in on load; the power-on sweep only runs when asked.
  let powerStart = -Infinity
  let fadeStart = -1
  let lastInput = performance.now()
  let saverOn = false
  /** How much of the screensaver shows, 0 to 1. */
  let saver = 0

  const invalidate = () => {
    dirty = true
  }

  // Anything that can change what the DOM looks like marks the texture dirty.
  const mutations = new MutationObserver(invalidate)
  mutations.observe(source, { subtree: true, childList: true, characterData: true, attributes: true })
  const resizes = new ResizeObserver(invalidate)
  resizes.observe(source)
  const events = new AbortController()
  const listen = (target: EventTarget, type: string, capture = false) =>
    target.addEventListener(type, invalidate, { signal: events.signal, passive: true, capture })
  listen(window, 'resize')
  listen(source, 'scroll', true)
  listen(source, 'load', true) // images
  listen(source, 'loadedmetadata', true) // videos get their size
  listen(source, 'loadeddata', true)
  listen(source, 'pointermove')
  listen(source, 'pointerleave')
  listen(source, 'pointerdown') // :active styles
  listen(window, 'pointerup')
  listen(window, 'pointercancel')
  listen(source, 'focusin')
  listen(source, 'focusout')
  listen(document.fonts, 'loadingdone')
  document.fonts.ready.then(invalidate)

  // Idle tracking for the screensaver. Moving the mouse or the wheel sends
  // the screensaver away. A key or a tap does so through wake(), whose caller
  // also keeps that key or tap from acting on a page nobody could see.
  const idle = (type: string, dismiss: boolean) =>
    window.addEventListener(
      type,
      () => {
        if (dismiss) saverOn = false
        if (!saverOn) lastInput = performance.now()
      },
      { signal: events.signal, passive: true },
    )
  idle('pointermove', true)
  idle('wheel', true)
  idle('keydown', false)
  idle('pointerdown', false)

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const elapsed = Math.min(100, now - lastFrame)
    lastFrame = now

    const nextDpr = Math.min(window.devicePixelRatio || 1, crtConfig.maxDpr)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (w === 0 || h === 0) return
    if (w !== width || h !== height || nextDpr !== dpr) {
      width = w
      height = h
      dpr = nextDpr
      canvas.width = page.width = Math.round(w * dpr)
      canvas.height = page.height = Math.round(h * dpr)
      gl.viewport(0, 0, canvas.width, canvas.height)
      // Empty trail textures of the new size.
      for (const trail of trails) {
        gl.bindTexture(gl.TEXTURE_2D, trail)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      }
      gl.bindTexture(gl.TEXTURE_2D, texture)
      dirty = true
    }

    const still = reducedMotion.matches

    // CSS animations and transitions don't fire mutations, so poll for them.
    let changed = false
    if (dirty || source.getAnimations({ subtree: true }).length > 0) {
      dirty = false
      paint(ctx, source, width, height, dpr)
      const style = getComputedStyle(source)
      background = cssToRgb(style.backgroundColor)
      foreground = cssToRgb(style.color)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page)
      const live = liveSources(source, width, height)
      if (live.length > 0) {
        blitLive(live)
        liveSeen = now
      }
      lastLive = now
      changed = true
      // Long enough for the brightest pixel to fade out completely.
      trailUntil = now + 6 * crtConfig.persistence
    } else if (now - lastLive >= LIVE_GAP) {
      // Nothing changed except video and game frames: copy only those.
      const live = liveSources(source, width, height)
      if (live.length > 0) {
        blitLive(live)
        lastLive = liveSeen = now
        changed = true
      }
    }
    if (changed) gl.generateMipmap(gl.TEXTURE_2D)

    // Persistence pass: page + previous trail -> the other trail texture.
    const trailing = !still && crtConfig.persistence > 0 && now < trailUntil
    if (trailing) {
      const target = 1 - newest
      gl.useProgram(phosphor)
      gl.bindFramebuffer(gl.FRAMEBUFFER, trailBuffers[target])
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, trails[newest])
      gl.activeTexture(gl.TEXTURE0)
      gl.uniform1f(decayLocation, Math.exp(-elapsed / crtConfig.persistence))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.useProgram(program)
      newest = target
      // The CRT pass reads the trail in place of the page, with its own mipmaps.
      gl.bindTexture(gl.TEXTURE_2D, trails[newest])
      gl.generateMipmap(gl.TEXTURE_2D)
    }

    // The screensaver starts after a while without input, unless a video or
    // the game is showing: keys pressed inside the game never reach this page.
    if (still) saverOn = false
    else if (!saverOn && now - lastInput > crtConfig.saverAfterMs && now - liveSeen > 1000) {
      saverOn = true
    }
    // One second to fade in, a quarter of a second to fade out.
    saver = Math.max(0, Math.min(1, saver + (saverOn ? elapsed / 1000 : -elapsed / 250)))

    const config = narrow.matches ? { ...crtConfig, ...crtMobile } : crtConfig
    for (const [name, value] of Object.entries(config)) {
      if (typeof value === 'number') gl.uniform1f(loc(name), value)
    }
    if (still) {
      for (const name of ['flicker', 'roll', 'hum', 'jitter']) gl.uniform1f(loc(name), 0)
    }
    gl.uniform3fv(loc('bezel'), hexToRgb(config.bezel))
    gl.uniform3fv(loc('uBg'), background)
    gl.uniform3fv(loc('uFg'), foreground)
    gl.uniform2f(loc('uRes'), canvas.width, canvas.height)
    gl.uniform1f(loc('uDpr'), dpr)
    gl.uniform1f(loc('uTime'), still ? 0 : now / 1000)
    gl.uniform1f(loc('uPower'), still ? 1 : Math.min(1, (now - powerStart) / crtConfig.powerOnMs))
    gl.uniform1f(loc('uSaver'), saver * saver * (3 - 2 * saver))
    if (fadeStart < 0) fadeStart = now
    const fade = still ? 1 : Math.min(1, (now - fadeStart) / crtConfig.fadeInMs)
    gl.uniform1f(loc('uFade'), fade * fade * (3 - 2 * fade))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    // Uploads on the next frame expect the page texture to be bound.
    if (trailing) gl.bindTexture(gl.TEXTURE_2D, texture)
  }
  raf = requestAnimationFrame(frame)

  const crt: Crt = {
    powerOn() {
      powerStart = performance.now()
    },
    wake() {
      if (!saverOn) return false
      saverOn = false
      lastInput = performance.now()
      return true
    },
    invalidate,
    destroy() {
      cancelAnimationFrame(raf)
      mutations.disconnect()
      resizes.disconnect()
      events.abort()
      gl.deleteTexture(texture)
      gl.deleteTexture(scratch)
      for (const trail of trails) gl.deleteTexture(trail)
      for (const buffer of trailBuffers) gl.deleteFramebuffer(buffer)
      gl.deleteFramebuffer(readBuffer)
      gl.deleteFramebuffer(drawBuffer)
      gl.deleteProgram(phosphor)
      gl.deleteProgram(program)
      if (active === crt) active = null
    },
  }
  active = crt
  return crt
}
