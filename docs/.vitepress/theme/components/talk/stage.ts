import { useEventListener, useMutationObserver } from '@vueuse/core'
import { type Ref, onBeforeUnmount, onMounted, watch } from 'vue'

import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import { TITLE, define } from '../../../../classroom/presentations/stage/defs.ts'
import { ZOOM } from '../../../../classroom/presentations/stage/schemas.ts'
import { RECORDING } from '../../../lib/shared/talk/recording/recorded.ts'
import { type Stop, heldIn, standingAt, stopAt } from '../../../lib/shared/talk/recording/recording.ts'
import { figure } from './figure.ts'
import type { Playback } from './playback.ts'

/**
 * Follows the recording on the stage's one frame loop while the player runs.
 * Paused seeks, manual steps, and a change of color scheme draw once. The SVG
 * definitions belong to the page and survive a return to the talk.
 */
export function useStage(
  host: Ref<HTMLElement | undefined>,
  stop: () => Stop,
  playback: Pick<Playback, 'playing' | 'stepped'>,
  audio: Ref<HTMLAudioElement | undefined>
): void {
  const drawn = figure(() => place())
  let sought = false
  const place = (): void => {
    // A player resting at zero with no seek yet has not taken the moment the page's address carries.
    const held = sought || audio.value?.currentTime ? undefined : heldIn(location.hash)
    const seconds = held ?? standingAt(audio.value)
    const stepped = playback.stepped.value
    const next = stepped ? stop() : stopAt(RECORDING.slides, seconds)
    drawn.place(next, seconds, stepped, playback.playing.value, audio.value)
  }
  const restyle = (): void => {
    drawn.restyle()
    place()
  }
  const running = { frame: place }
  useEventListener(audio, 'seeking', () => (sought = true))
  useEventListener(audio, 'seeked', () => {
    drawn.seek()
    place()
  })
  useEventListener('online', () => drawn.reconnect())
  onMounted(() => {
    if (!document.querySelector(`#${TITLE}`)) define(document.body)
    const frame = host.value!
    frame.classList.add('tk-frame', 'tk-stage')
    frame.style.setProperty('--tk-zoom', String(ZOOM))
    drawn.mount(frame)
    watch(
      playback.playing,
      playing => {
        if (playing) loop.add(running)
        else loop.drop(running)
        place()
      },
      { immediate: true }
    )
    watch([stop, playback.stepped, loop.paused], place)
    useMutationObserver(document.documentElement, restyle, { attributeFilter: ['class'] })
  })
  onBeforeUnmount(() => {
    loop.drop(running)
    drawn.dispose()
  })
}
