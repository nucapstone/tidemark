import * as svg from '@tidemark/kit/drawing'
import { useEventListener, useTimeoutFn } from '@vueuse/core'
import { type ComputedRef, type Ref, computed, ref, shallowRef, watch } from 'vue'

import { RECORDING } from '../../../lib/shared/talk/recording/recorded.ts'
import * as recording from '../../../lib/shared/talk/recording/recording.ts'
import type { Stop } from '../../../lib/shared/talk/recording/recording.ts'
import { followAudio } from './audio.ts'
import { STOPS, indexOfStop } from './stops.ts'

/**
 * What the page reads of the recording's playback.
 */
export interface Playback {
  /** A recording or playback error to announce to the reader. */
  error: Ref<string>
  /** Pauses playback, seeks to the opening moment of `stop`, and shows that beat as drawn. */
  go: (stop: Stop) => void
  /** Whether the audio element is muted. */
  muted: Ref<boolean>
  /** Pauses playback if running. */
  pause: () => void
  /** Plays a slide from its start to the end of its narration, the one on the stage by default. */
  playSlide: (slide?: number) => void
  /** Whether the recording plays. */
  playing: Ref<boolean>
  /** Moves the playhead during a drag without rewriting the page's address on every pixel. */
  previewSeek: (seconds: number) => void
  /** Seeks the recording to a moment and writes that moment into the page's address. */
  seek: (seconds: number) => void
  /** The stop the figure shows: the recording's, or the one a reader stepped to while it is paused. */
  shown: ComputedRef<Stop>
  /** Whether playback is limited to one slide. */
  single: ComputedRef<boolean>
  /** The index of the transcript line being spoken, or -1. */
  spoken: ComputedRef<number>
  /** Steps the figure by `by` beats while the recording is paused. */
  step: (by: number) => void
  /** Whether the figure has left the recording for a beat the reader picked. */
  stepped: ComputedRef<boolean>
  /** The live recording playhead in seconds. */
  time: Ref<number>
  /** Toggles audio mute on the media element. */
  toggleMute: () => void
  /** Starts or pauses full playback of the recording. */
  togglePlay: () => void
  /** Whether the recording was asked to play and is not yet sounding. */
  waiting: Ref<boolean>
}

interface Clip {
  end: number
  start: number
}

/** The second of the recording at which the beat at `stop` begins. */
const startOf = ({ beat, slide }: Stop): number => RECORDING.slides[slide]![beat]!

/** Whether `seconds` is where the beat a reader stepped to begins, as near as a player holds it. */
const onStep = (stop: Stop | undefined, seconds: number): boolean => !!stop && Math.abs(seconds - startOf(stop)) < 0.05

/**
 * The native clock can skip the gap between slides at double speed. Set
 * a timer for the remaining audio at the current rate and check the player
 * again when it fires in case playback has stalled.
 */
function limitSlide(
  audio: Ref<HTMLAudioElement | undefined>,
  clip: Ref<Clip | undefined>,
  seek: Playback['seek']
): void {
  let delay = 0
  const timer = useTimeoutFn(check, () => delay, { immediate: false })

  function check(): void {
    timer.stop()
    const player = audio.value
    const limit = clip.value
    if (!limit || !player || player.seeking) return
    const left = limit.end - player.currentTime
    if (left <= 0) {
      clip.value = undefined
      player.pause()
      seek(limit.end)
    } else if (!player.paused && player.playbackRate > 0) {
      delay = Math.max(10, (1000 * left) / player.playbackRate)
      timer.start()
    }
  }

  useEventListener(audio, ['timeupdate', 'playing', 'ratechange', 'seeked'], check)
  useEventListener(audio, 'waiting', timer.stop)
  useEventListener(audio, ['pause', 'ended'], () => {
    if (audio.value?.paused || audio.value?.ended) {
      timer.stop()
      clip.value = undefined
    }
  })
  useEventListener(audio, 'seeking', () => {
    timer.stop()
    const time = audio.value!.currentTime
    if (clip.value && (time < clip.value.start || time >= clip.value.end)) clip.value = undefined
  })
}

/**
 * Stops in the gap after the voice, leaving the last slide to play through
 * its closing animation. A pause or a scrub outside the slide releases the
 * limit so the native player can play the whole talk again.
 */
function oneSlide(
  audio: Ref<HTMLAudioElement | undefined>,
  shown: Playback['shown'],
  seek: Playback['seek'],
  startPlayback: () => void,
  error: Playback['error']
): Pick<Playback, 'playSlide' | 'single'> {
  const clip = shallowRef<Clip>()
  limitSlide(audio, clip, seek)
  watch(
    error,
    message => {
      if (message) clip.value = undefined
    },
    { flush: 'sync' }
  )
  return {
    playSlide(slide = shown.value.slide) {
      if (!audio.value) return
      const start = RECORDING.slides[slide]![0]!
      const next = RECORDING.slides[slide + 1]?.[0]
      const end = next === undefined ? RECORDING.duration : (RECORDING.voices?.[slide]?.[1] ?? next)
      clip.value = { end, start }
      seek(start)
      startPlayback()
    },
    single: computed(() => !!clip.value)
  }
}

/**
 * Builds the direct transport actions (`go`, `pause`, `toggleMute`, `togglePlay`)
 * over the audio element and reactive refs.
 */
function transport(
  audio: Ref<HTMLAudioElement | undefined>,
  currentTime: Ref<number>,
  startPlayback: () => void,
  muted: Ref<boolean>,
  stepped: Ref<Stop | undefined>,
  move: (seconds: number) => void,
  seek: (seconds: number) => void,
  open: () => void
) {
  const pause = (): void => {
    const player = audio.value
    if (player && !player.paused) player.pause()
  }
  const go = ({ beat, slide }: Stop): void => {
    pause()
    const target = svg.clamp(slide, 0, RECORDING.slides.length - 1)
    const stop = { beat: svg.clamp(beat, 0, RECORDING.slides[target]!.length - 1), slide: target }
    seek(startOf(stop))
    stepped.value = stop
  }
  const togglePlay = (): void => {
    const player = audio.value
    if (!player) return
    if (!player.paused) {
      player.pause()
      return
    }
    if (currentTime.value >= RECORDING.duration - 0.5) move(0)
    else if (stepped.value) move(startOf(stepped.value))
    else open()
    startPlayback()
  }
  const toggleMute = (): void => {
    const player = audio.value
    if (!player) return
    player.muted = !player.muted
    muted.value = player.muted
  }
  return { go, pause, toggleMute, togglePlay }
}

function followAddress(audio: Ref<HTMLAudioElement | undefined>, opened: () => void): void {
  useEventListener('hashchange', opened)
  useEventListener(audio, 'loadedmetadata', opened, { once: true })
  watch(
    audio,
    element => {
      if (element && element.readyState > 0) opened()
    },
    { flush: 'post' }
  )
}

/** Reads the playhead through each native seek, and writes it on each pause. */
function followSeeks(
  audio: Ref<HTMLAudioElement | undefined>,
  stepped: Ref<Stop | undefined>,
  readTime: () => void,
  written: () => void
): void {
  useEventListener(audio, 'seeking', () => {
    // A step's own seek lands on its beat's start, and any other seek leaves the step.
    if (!onStep(stepped.value, audio.value!.currentTime)) stepped.value = undefined
    readTime()
  })
  // A single drag can complete hundreds of native seeks. Only the gesture's
  // final seek commits a fragment, keeping WebKit below its history rate limit.
  useEventListener(audio, 'seeked', readTime)
  useEventListener(audio, 'pause', () => {
    if (audio.value!.paused) {
      readTime()
      written()
    }
  })
}

function position(
  audio: Ref<HTMLAudioElement | undefined>,
  stepped: Ref<Stop | undefined>,
  currentTime: Ref<number>,
  readTime: () => void
) {
  let previewing = false
  let chosen = false
  // Move the actual playhead once before play() can start and update the figure
  // before the browser's next timeupdate, without a second reactive seek.
  const move = (seconds: number): void => {
    const clamped = svg.clamp(seconds, 0, RECORDING.duration)
    chosen = true
    stepped.value = undefined
    if (audio.value) audio.value.currentTime = clamped
    currentTime.value = clamped
  }
  // A reader who has picked no moment, not even zero, starts where the sound does.
  const open = (): void => {
    if (!chosen && audio.value && !audio.value.currentTime) audio.value.currentTime = recording.FIRST_SOUND
  }
  // Seeking ahead of a press fetches a WebM's index, which the press would wait on.
  const opened = (): void => {
    const held = recording.heldIn(location.hash)
    if (held === undefined) open()
    else if (!previewing && !onStep(stepped.value, held)) move(Math.min(held, RECORDING.duration))
  }
  const written = (): void => {
    const hash = recording.addressOf(currentTime.value)
    if (!previewing && location.hash !== hash) history.replaceState(history.state, '', hash)
  }
  const seek = (seconds: number): void => {
    previewing = false
    move(seconds)
    written()
  }
  followAddress(audio, opened)
  followSeeks(audio, stepped, readTime, written)
  const previewSeek = (seconds: number): void => {
    previewing = true
    move(seconds)
  }
  return { move, open, previewSeek, seek }
}

/**
 * Follows the recording in `audio`: the stop it stands at, the line being
 * spoken, and the stop a reader stepped the figure to while it is paused,
 * which the next play or seek gives back to the recording. The moment the
 * page's address carries is set once the file's length is known, and each seek
 * and each pause writes its moment into the address.
 */
export function usePlayback(audio: Ref<HTMLAudioElement | undefined>): Playback {
  const { currentTime, error, muted, playing, readTime, startPlayback, waiting } = followAudio(audio)
  const stepped = ref<Stop>()
  const at = computed(() => recording.stopAt(RECORDING.slides, currentTime.value))
  const shown = computed(() => (playing.value ? at.value : (stepped.value ?? at.value)))
  const { move, open, previewSeek, seek } = position(audio, stepped, currentTime, readTime)
  watch(playing, active => {
    if (active) stepped.value = undefined
  })
  return {
    ...oneSlide(audio, shown, seek, startPlayback, error),
    ...transport(audio, currentTime, startPlayback, muted, stepped, move, seek, open),
    error,
    muted,
    playing,
    previewSeek,
    seek,
    shown,
    spoken: computed(() => recording.lineAt(RECORDING.lines, currentTime.value, RECORDING.voices)),
    step: by => {
      stepped.value = STOPS[svg.clamp(indexOfStop(shown.value) + by, 0, STOPS.length - 1)]
    },
    stepped: computed(() => !playing.value && !!stepped.value),
    time: currentTime,
    waiting
  }
}
