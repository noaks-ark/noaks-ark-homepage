import { useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { changeVolume, getMusicState, nextTrack, prevTrack, setVolume, subscribeMusic, toggleMusic } from './music'

// Nerd Font icons: fa-play, fa-pause, fa-step_backward, fa-step_forward, fa-volume_up.
const ICON = { playing: '\uf04b', paused: '\uf04c', prev: '\uf048', next: '\uf051', volume: '\uf028' }

/**
 * Longest title shown. The CRT painter does not clip overflowing text, so
 * long names are cut here instead of with CSS.
 */
const MAX_TITLE = 18
/** The same, in the small version shown beside a game. */
const MAX_TITLE_COMPACT = 16
/** Characters the title and artist share on the first row, beside the time. */
const ROW_TEXT = 21
/** An artist cut shorter than this is left out. */
const MIN_ARTIST = 4

/** The slider moves in steps, so a drag does not repaint the CRT per pixel. */
const VOLUME_STEP = 0.05

function shorten(text: string, max: number) {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

function clock(seconds: number) {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/**
 * Volume slider. Built from plain boxes because the CRT painter does not
 * draw a native range input.
 */
function Volume({ volume }: { volume: number }) {
  const setFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const fraction = (e.clientX - rect.left) / rect.width
    setVolume(Math.round(fraction / VOLUME_STEP) * VOLUME_STEP)
  }
  const onKey = (e: KeyboardEvent) => {
    const delta = { ArrowRight: VOLUME_STEP, ArrowUp: VOLUME_STEP, ArrowLeft: -VOLUME_STEP, ArrowDown: -VOLUME_STEP }[e.key]
    if (!delta) return
    e.preventDefault()
    changeVolume(delta)
  }
  const percent = Math.round(volume * 100)

  return (
    <div className="music-volume">
      <span>{ICON.volume}</span>
      <div
        className="music-slider"
        role="slider"
        tabIndex={0}
        aria-label="Music volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setFromPointer(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setFromPointer(e)
        }}
        onKeyDown={onKey}
      >
        <div className="music-bar">
          <div className="music-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <span className="music-key keys-only">+/-</span>
    </div>
  )
}

/**
 * Now-playing box in the bottom-right corner (one line above the status bar
 * on touch devices). It shows and controls the player in music.ts. Rendered
 * outside any Screen, so it stays put between pages.
 *
 * Two rows under a thin progress strip: the track, then the controls. Each
 * button shows its key beside its icon.
 *
 * On a play page it is compact: narrower, and without the artist, time and
 * keys, to leave the screen to the game.
 */
export function MusicWidget() {
  const music = useSyncExternalStore(subscribeMusic, getMusicState)
  const compact = useRouterState({ select: (state) => state.location.pathname.endsWith('/play') })

  if (music.status === 'idle') return null

  if (music.status === 'error') {
    return (
      <aside className="music" aria-label="Music">
        <p className="music-note">music unavailable</p>
      </aside>
    )
  }

  const playing = music.status === 'playing'
  const progress = music.duration > 0 ? Math.min(1, music.position / music.duration) : 0
  const title = shorten(music.title, compact ? MAX_TITLE_COMPACT : MAX_TITLE)
  // The artist takes what the title leaves, less the gap and the "- " mark.
  const artistRoom = ROW_TEXT - title.length - 3

  return (
    <aside className="music" aria-label="Music" data-compact={compact || undefined}>
      <div className="music-progress">
        <div className="music-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="music-track">
        <span className="music-title">{title}</span>
        {artistRoom >= MIN_ARTIST && <span className="music-artist">- {shorten(music.artist, artistRoom)}</span>}
        <span className="music-time">
          {clock(music.position)}/{clock(music.duration)}
        </span>
      </p>
      <div className="music-controls">
        <button type="button" className="music-button" aria-label="Previous track" onClick={prevTrack}>
          <span className="music-key keys-only">b</span>
          {ICON.prev}
        </button>
        <button type="button" className="music-button" aria-label="Next track" onClick={nextTrack}>
          {ICON.next}
          <span className="music-key keys-only">n</span>
        </button>
        <span className="music-sep">|</span>
        <button
          type="button"
          className="music-button music-state"
          data-playing={playing || undefined}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={toggleMusic}
        >
          {playing ? ICON.playing : ICON.paused}
          <span className="music-key keys-only">s</span>
        </button>
        <Volume volume={music.volume} />
      </div>
    </aside>
  )
}
