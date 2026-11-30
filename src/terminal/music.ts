import { audioOutput } from "./audio";

/**
 * Background music: the tracks in public/sounds/music, played in random
 * order. MusicWidget draws the player from the state kept here.
 *
 * One <audio> element streams the current track, so nothing is downloaded
 * before it is needed. Its sound goes through the shared audio graph in
 * audio.ts, which means the mute key covers the music too.
 */

interface Track {
  title: string;
  artist: string;
  file: string;
  /**
   * Volume correction in decibels for a track mastered louder or quieter
   * than the rest. Negative is quieter; -6 halves the level.
   */
  trimDb?: number;
}

const TRACKS: Track[] = [
  // Measured about 6 dB louder than Flim, IZ US and Rhubarb.
  {
    title: "Dolby C [Ambient edit]",
    artist: "Aphex Twin",
    file: "/sounds/music/dolby-c.mp3",
    trimDb: -6,
  },
  { title: "Fingerbib", artist: "Aphex Twin", file: "/sounds/music/fingerbib.mp3" },
  { title: "Flim", artist: "Aphex Twin", file: "/sounds/music/flim.mp3" },
  { title: "IZ US", artist: "Aphex Twin", file: "/sounds/music/iz-us.mp3" },
  { title: "Rhubarb (#3)", artist: "Aphex Twin", file: "/sounds/music/rhubarb-3.mp3" },
];

const DEFAULT_VOLUME = 0.2;
const VOLUME_KEY = "music-volume";
const FADE_SECONDS = 2;

/**
 * Makes the music sound like it comes from the small speaker of an old TV.
 * Tune by ear; see tvSpeaker for what each value feeds.
 */
const SPEAKER = {
  /** Nothing above this gets through. Raise for a less muffled sound. */
  highCutHz: 4500,
  /** The cabinet's own resonance, which gives the boxy, nasal tone. */
  boxHz: 1800,
  boxDb: 5,
  /** Amplifier distortion: 1 is barely any, 4 is heavy. */
  drive: 2,
  /** Slow pitch wobble: how often it swings, and by how many seconds of delay. 0 depth turns it off. */
  wobbleHz: 0.5,
  wobbleDepth: 0.00025,
  /** Makes up for the loudness the filters take away. */
  makeup: 1.5,
};

export interface MusicState {
  /** `idle` until the visitor boots; `error` when no track could be played. */
  status: "idle" | "playing" | "paused" | "error";
  title: string;
  artist: string;
  /** Zero-based position in the current shuffled order. */
  index: number;
  count: number;
  /** Seconds. */
  position: number;
  duration: number;
  /** Slider position, 0 to 1. */
  volume: number;
}

function savedVolume() {
  try {
    const saved = Number.parseFloat(localStorage.getItem(VOLUME_KEY) ?? "");
    if (saved >= 0 && saved <= 1) return saved;
  } catch {
    // Storage can be unavailable (private windows); use the default.
  }
  return DEFAULT_VOLUME;
}

let state: MusicState = {
  status: "idle",
  title: "",
  artist: "",
  index: 0,
  count: TRACKS.length,
  position: 0,
  duration: 0,
  volume: savedVolume(),
};
const listeners = new Set<() => void>();

function update(patch: Partial<MusicState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function subscribeMusic(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getMusicState() {
  return state;
}

let element: HTMLAudioElement | null = null;
let gain: GainNode | null = null;
/** Applies the current track's trimDb. Separate from `gain`, which is the visitor's volume. */
let trim: GainNode | null = null;
/** Indexes into TRACKS, in the order they play. */
let order: number[] = [];
/** Tracks in a row that failed to load. */
let failures = 0;
/** The music was playing when the tab was hidden. */
let resumeOnShow = false;

/** A new random order that does not start with the track `avoid`. */
function shuffle(avoid?: number) {
  const next = TRACKS.map((_, i) => i);
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  if (next.length > 1 && next[0] === avoid) [next[0], next[1]] = [next[1], next[0]];
  return next;
}

/** Slider positions feel even when the loudness follows their square. */
const gainFor = (volume: number) => volume * volume;

/** Builds the TV-speaker effect. Sound goes in at `input` and comes out of `output`. */
function tvSpeaker(ctx: AudioContext) {
  // One speaker, so both channels are mixed into one.
  const mono = ctx.createGain();
  mono.channelCount = 1;
  mono.channelCountMode = "explicit";

  const box = ctx.createBiquadFilter();
  box.type = "peaking";
  box.frequency.value = SPEAKER.boxHz;
  box.gain.value = SPEAKER.boxDb;
  box.Q.value = 1;

  const highCut = ctx.createBiquadFilter();
  highCut.type = "lowpass";
  highCut.frequency.value = SPEAKER.highCutHz;

  // A soft clip: loud peaks are rounded off, as an overdriven amplifier does.
  const amp = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(SPEAKER.drive * x) / Math.tanh(SPEAKER.drive);
  }
  amp.curve = curve;
  amp.oversample = "2x";

  // A delay whose length swings slowly, which bends the pitch up and down.
  const wobble = ctx.createDelay(0.05);
  wobble.delayTime.value = 0.005;
  const swing = ctx.createOscillator();
  swing.frequency.value = SPEAKER.wobbleHz;
  const depth = ctx.createGain();
  depth.gain.value = SPEAKER.wobbleDepth;
  swing.connect(depth).connect(wobble.delayTime);
  swing.start();

  const makeup = ctx.createGain();
  makeup.gain.value = SPEAKER.makeup;

  // The bass is left alone on purpose, although a real small speaker has none.
  mono.connect(box).connect(highCut).connect(amp).connect(wobble).connect(makeup);
  return { input: mono, output: makeup };
}

function play() {
  element?.play().catch((err: unknown) => {
    // Changing track interrupts a pending play(); only a refusal matters.
    if (err instanceof DOMException && err.name === "NotAllowedError") update({ status: "paused" });
  });
}

/** Plays the track at `position` in the order; past the end, reshuffles. */
function load(position: number) {
  if (!element) return;
  if (position >= order.length) {
    order = shuffle(order[order.length - 1]);
    position = 0;
  }
  position = Math.max(0, position);
  const track = TRACKS[order[position]];
  element.src = track.file;
  if (trim) trim.gain.value = 10 ** ((track.trimDb ?? 0) / 20);
  update({ title: track.title, artist: track.artist, index: position, position: 0, duration: 0 });
  play();
}

/**
 * Starts the music. Browsers only allow playback after a user gesture, so
 * call this from a key or pointer handler, after unlockAudio (Boot does).
 * Calling it again does nothing.
 */
export function startMusic() {
  const output = audioOutput();
  if (element || !output) return;
  const { ctx, master } = output;

  const audio = new Audio();
  audio.preload = "auto";
  element = audio;

  // A gain node, not audio.volume, which iOS does not let a page change.
  gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(gainFor(state.volume), ctx.currentTime + FADE_SECONDS);
  const speaker = tvSpeaker(ctx);
  // Before the speaker effect, so a loud track does not also distort more.
  trim = ctx.createGain();
  ctx.createMediaElementSource(audio).connect(trim).connect(speaker.input);
  speaker.output.connect(gain).connect(master);

  audio.addEventListener("playing", () => {
    failures = 0;
    update({ status: "playing" });
  });
  audio.addEventListener("pause", () => {
    // A track that ends also pauses; the next one starts straight away.
    if (!audio.ended) update({ status: "paused" });
  });
  audio.addEventListener("durationchange", () => {
    if (Number.isFinite(audio.duration)) update({ duration: audio.duration });
  });
  audio.addEventListener("timeupdate", () => {
    // Every change repaints the whole CRT, so only report whole seconds.
    if (Math.floor(audio.currentTime) === Math.floor(state.position)) return;
    update({ position: audio.currentTime });
  });
  audio.addEventListener("ended", () => load(state.index + 1));
  audio.addEventListener("error", () => {
    console.warn("[music] could not play", audio.src);
    failures++;
    if (failures >= TRACKS.length) update({ status: "error" });
    else load(state.index + 1);
  });

  // audio.ts silences a hidden tab; pause as well, so the track does not run on unheard.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      resumeOnShow = !audio.paused;
      audio.pause();
    } else if (resumeOnShow) {
      play();
    }
  });

  order = shuffle();
  load(0);
}

export function toggleMusic() {
  if (!element) return;
  if (element.paused) play();
  else element.pause();
}

export function nextTrack() {
  load(state.index + 1);
}

/** Goes back one track; on the first track of the order, restarts it. */
export function prevTrack() {
  load(state.index - 1);
}

/** Sets the music volume, 0 to 1, and remembers it for the next visit. */
export function setVolume(volume: number) {
  const next = Math.min(1, Math.max(0, Math.round(volume * 100) / 100));
  if (next === state.volume) return;
  const output = audioOutput();
  if (gain && output) {
    const now = output.ctx.currentTime;
    // Stops the fade-in where it is. Firefox lacks cancelAndHoldAtTime.
    if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now);
    else gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(gainFor(next), now, 0.03);
  }
  try {
    localStorage.setItem(VOLUME_KEY, String(next));
  } catch {
    // Not saved; the volume still applies to this visit.
  }
  update({ volume: next });
}

export function changeVolume(delta: number) {
  setVolume(state.volume + delta);
}
