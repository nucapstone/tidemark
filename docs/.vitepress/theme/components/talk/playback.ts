import * as svg                                                         from '@tidemark/kit/drawing'
import { useEventListener, useTimeoutFn }                               from '@vueuse/core'
import { type ComputedRef, type Ref, computed, ref, shallowRef, watch } from 'vue'

import { RECORDING }                                    from '../../../lib/shared/talk/recorded.ts'
import { type Stop, addressOf, heldIn, lineAt, stopAt } from '../../../lib/shared/talk/recording.ts'
import { STOPS, indexOfStop }                           from './stops.ts'

/**
 * What the page reads of the recording's playback.
 */
export interface Playback {
  /** Plays a slide from its start to the end of its narration, the one on the stage by default. */
  playSlide : (slide?: number) => void
  /** Whether the recording plays. */
  playing   : Ref<boolean>
  /** Seeks the recording to a moment. */
  seek      : (seconds: number) => void
  /** The stop the figure shows: the recording's, or the one a reader stepped to while it is paused. */
  shown     : ComputedRef<Stop>
  /** Whether playback is limited to one slide. */
  single    : ComputedRef<boolean>
  /** The index of the transcript line being spoken, or -1. */
  spoken    : ComputedRef<number>
  /** Steps the figure by `by` beats while the recording is paused. */
  step      : (by: number) => void
  /** Whether the figure has left the recording for a beat the reader picked. */
  stepped   : ComputedRef<boolean>
}

interface Clip {
  end   : number
  start : number
}

/**
 * The native clock can skip the gap between slides at double speed. Set
 * a timer for the remaining audio at the current rate and check the player
 * again when it fires in case playback has stalled.
 */
function limitSlide(
  audio : Ref<HTMLAudioElement | undefined>,
  clip  : Ref<Clip | undefined>,
  seek  : Playback['seek']
): void {
  let delay = 0
  const timer = useTimeoutFn(check, () => delay, { immediate: false })

  function check(): void {
    timer.stop()
    const player = audio.value
    const limit  = clip.value
    if (!limit || !player || player.seeking) return
    const left = limit.end - player.currentTime
    if (left <= 0) {
      clip.value = undefined
      player.pause()
      seek(limit.end)
    } else if (!player.paused && player.playbackRate > 0) {
      delay = Math.max(10, 1000 * left / player.playbackRate)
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
  audio : Ref<HTMLAudioElement | undefined>,
  shown : Playback['shown'],
  seek  : Playback['seek']
): Pick<Playback, 'playSlide' | 'single'> {
  const clip = shallowRef<Clip>()
  limitSlide(audio, clip, seek)
  return {
    playSlide(slide = shown.value.slide) {
      const player = audio.value
      if (!player) return
      const start     = RECORDING.slides[slide]![0]!
      const next      = RECORDING.slides[slide + 1]?.[0]
      const end       = next === undefined ? RECORDING.duration : RECORDING.voices?.[slide]?.[1] ?? next
      const limit     = { end, start }
      clip.value      = limit
      seek(start)
      void player.play().catch(() => {
        if (clip.value === limit) clip.value = undefined
      })
    },
    single: computed(() => !!clip.value)
  }
}

/**
 * Tracks the element's playhead and playing state from its own properties on
 * each native event, avoiding duplicate reactive seeks and out-of-order play
 * or buffering transitions.
 */
function followAudio(audio: Ref<HTMLAudioElement | undefined>) {
  const currentTime = shallowRef(0)
  const playing     = shallowRef(false)
  const readTime    = (): void => { currentTime.value = audio.value!.currentTime }
  useEventListener(audio, 'timeupdate', readTime, { passive: true })
  useEventListener(audio, ['play', 'playing', 'pause', 'ended'], () => {
    playing.value = !audio.value!.paused && !audio.value!.ended
  })
  return { currentTime, playing, readTime }
}

/**
 * Follows the recording in `audio`: the stop it stands at, the line being
 * spoken, and the stop a reader stepped the figure to while it is paused,
 * which the next play or seek gives back to the recording. The moment the
 * page's address carries is set once the file's length is known, and each seek
 * and each pause writes its moment into the address.
 */
export function usePlayback(audio: Ref<HTMLAudioElement | undefined>): Playback {
  const { currentTime, playing, readTime } = followAudio(audio)
  const stepped = ref<Stop>()
  const at      = computed(() => stopAt(RECORDING.slides, currentTime.value))
  const shown   = computed(() => playing.value ? at.value : stepped.value ?? at.value)
  // Move the actual playhead once before play() can start and update the figure
  // before the browser's next timeupdate, without a second reactive seek.
  const move = (seconds: number): void => {
    stepped.value = undefined
    if (audio.value) audio.value.currentTime = seconds
    currentTime.value = seconds
  }
  const opened = (): void => {
    const held = heldIn(location.hash)
    if (held !== undefined) move(Math.min(held, RECORDING.duration))
  }
  const written = (): void => { history.replaceState(history.state, '', addressOf(currentTime.value)) }
  const seek    = (seconds: number): void => {
    move(seconds)
    written()
  }
  useEventListener('hashchange', opened)
  useEventListener(audio, 'loadedmetadata', opened, { once: true })
  watch(audio, element => { if (element && element.readyState > 0) opened() }, { flush: 'post' })
  useEventListener(audio, 'seeking', () => { stepped.value = undefined; readTime() })
  useEventListener(audio, 'seeked', () => { readTime(); written() })
  useEventListener(audio, 'pause', () => { if (audio.value!.paused) { readTime(); written() } })
  watch(playing, active => { if (active) stepped.value = undefined })
  return {
    ...oneSlide(audio, shown, seek),
    playing,
    seek,
    shown,
    spoken  : computed(() => lineAt(RECORDING.lines, currentTime.value, RECORDING.voices)),
    step    : by => {
      stepped.value = STOPS[svg.clamp(indexOfStop(shown.value) + by, 0, STOPS.length - 1)]
    },
    stepped : computed(() => !playing.value && !!stepped.value)
  }
}
