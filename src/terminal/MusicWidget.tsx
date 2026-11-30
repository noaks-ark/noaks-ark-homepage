import { useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { changeVolume, getMusicState, nextTrack, setVolume, subscribeMusic, toggleMusic } from './music'

// Nerd Font icons: fa-play, fa-pause, fa-step_forward.
const ICON = { playing: '', paused: '', next: '' }

/**
 * Longest title or artist shown. The CRT painter does not clip overflowing
 * text, so long names are cut here instead of with CSS.
 */
const MAX_TEXT = 26
/** The same, in the small version shown beside a game. */
const MAX_TEXT_COMPACT = 16

/** The slider moves in steps, so a drag does not repaint the CRT per pixel. */
const VOLUME_STEP = 0.05

function shorten(text: string, max = MAX_TEXT) {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

function clock(seconds: number) {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

const pad = (n: number) => String(n).padStart(2, '0')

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
      <span>vol</span>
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
      <span className="music-percent">{percent}%</span>
    </div>
  )
}

/**
 * Now-playing box in the bottom-right corner (one line above the status bar
 * on touch devices). It shows and controls the player in music.ts. Rendered
 * outside any Screen, so it stays put between pages.
 *
 * On a play page it is compact: smaller, in the corner, and without the
 * heading, artist and key hints, to leave the screen to the game.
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

  return (
    <aside className="music" aria-label="Music" data-compact={compact || undefined}>
      <p className="music-head">
        <span>now playing</span>
        <span>
          {pad(music.index + 1)}/{pad(music.count)}
        </span>
      </p>
      <p className="music-track">
        <button
          type="button"
          className="music-button music-state"
          data-playing={playing || undefined}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={toggleMusic}
        >
          {playing ? ICON.playing : ICON.paused}
        </button>
        <span className="music-title">{shorten(music.title, compact ? MAX_TEXT_COMPACT : MAX_TEXT)}</span>
      </p>
      <p className="music-artist">{shorten(music.artist)}</p>
      <div className="music-foot">
        <div className="music-bar">
          <div className="music-fill" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="music-time">
          {clock(music.position)}/{clock(music.duration)}
        </span>
        <button type="button" className="music-button" aria-label="Next track" onClick={nextTrack}>
          {ICON.next}
        </button>
      </div>
      <Volume volume={music.volume} />
      <p className="music-keys keys-only">s pause · n next · b prev · +/- vol</p>
    </aside>
  )
}
