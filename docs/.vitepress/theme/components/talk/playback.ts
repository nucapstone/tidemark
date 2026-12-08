import { useEventListener, useMediaControls } from '@vueuse/core'
import { type ComputedRef, type Ref, computed, ref, watch } from 'vue'

import { RECORDING }                                    from '../../../lib/shared/talk/recorded.ts'
import { type Stop, addressOf, heldIn, lineAt, stopAt } from '../../../lib/shared/talk/recording.ts'
import { STOPS }                                        from './stops.ts'

/**
 * What the page reads of the recording's playback.
 */
export interface Playback {
  /** Whether the recording plays. */
  playing : Ref<boolean>
  /** Seeks the recording to a moment. */
  seek    : (seconds: number) => void
  /** The stop the figure shows: the recording's, or the one a reader stepped to while it is paused. */
  shown   : ComputedRef<Stop>
  /** The index of the transcript line being spoken, or -1. */
  spoken  : ComputedRef<number>
  /** Steps the figure by `by` beats while the recording is paused. */
  step    : (by: number) => void
}

/**
 * Follows the recording in `video`: the stop it stands at, the line being
 * spoken, and the stop a reader stepped the figure to while it is paused,
 * which the next play or seek gives back to the recording. The moment the
 * page's address carries is set once the file's length is known, and each seek
 * and each pause writes its moment into the address.
 */
export function usePlayback(video: Ref<HTMLVideoElement | undefined>): Playback {
  const media   = useMediaControls(video)
  const stepped = ref<Stop>()
  const at      = computed(() => stopAt(RECORDING.slides, media.currentTime.value))
  const shown   = computed(() => media.playing.value ? at.value : stepped.value ?? at.value)
  const opened  = (): void => {
    const held = heldIn(location.hash)
    if (held !== undefined && video.value) video.value.currentTime = Math.min(held, RECORDING.duration)
  }
  const written = (): void => { history.replaceState(history.state, '', addressOf(media.currentTime.value)) }
  useEventListener('hashchange', opened)
  useEventListener(video, 'loadedmetadata', opened, { once: true })
  watch(video, element => { if (element && element.readyState > 0) opened() }, { flush: 'post' })
  useEventListener(video, 'seeking', () => { stepped.value = undefined })
  useEventListener(video, 'seeked', written)
  watch(media.playing, playing => {
    if (playing) stepped.value = undefined
    else written()
  })
  return {
    playing : media.playing,
    seek    : seconds => { media.currentTime.value = seconds },
    shown   : shown,
    spoken  : computed(() => lineAt(RECORDING.lines, media.currentTime.value)),
    step    : by => {
      const index = STOPS.findIndex(({ beat, slide }) => beat === shown.value.beat && slide === shown.value.slide)
      stepped.value = STOPS[Math.min(Math.max(index + by, 0), STOPS.length - 1)]
    }
  }
}
