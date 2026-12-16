import '../../../../classroom/presentations/styles/2.0/stage/stage.css'

import { useEventListener }                            from '@vueuse/core'
import { type Ref, onBeforeUnmount, onMounted, watch } from 'vue'

import * as loop             from '../../../../classroom/presentations/beats/loop.ts'
import { TITLE, define }     from '../../../../classroom/presentations/stage/defs.ts'
import { ZOOM }              from '../../../../classroom/presentations/stage/schemas.ts'
import { RECORDING }         from '../../../lib/shared/talk/recorded.ts'
import { type Stop, stopAt } from '../../../lib/shared/talk/recording.ts'
import type { Playback }     from './playback.ts'
import { speaker }           from './speaker.ts'
import { stage }             from './stage-drawing.ts'

/**
 * Follows the recording on the stage's one frame loop while the player runs.
 * Paused seeks and manual steps draw once. The SVG definitions belong to the
 * page and survive a return to the talk.
 */
export function useStage(
  host     : Ref<HTMLElement | undefined>,
  stop     : () => Stop,
  playback : Playback,
  audio    : Ref<HTMLAudioElement | undefined>
): void {
  let showing: ReturnType<typeof stage> | undefined
  let portrait: ReturnType<typeof speaker> | undefined
  const place = (): void => {
    const seconds = audio.value?.currentTime ?? 0
    const stepped = playback.stepped.value
    const next    = stepped ? stop() : stopAt(RECORDING.slides, seconds)
    showing?.place(next, seconds, stepped, playback.playing.value)
    portrait?.place(next.slide, seconds, playback.playing.value, audio.value, stepped)
  }
  const running = { frame: place }
  useEventListener(audio, 'seeked', () => {
    portrait?.reset()
    place()
  })
  onMounted(() => {
    if (!document.querySelector(`#${TITLE}`)) define(document.body)
    const frame = host.value!
    frame.classList.add('tk-frame', 'tk-stage')
    frame.style.setProperty('--tk-zoom', String(ZOOM))
    showing  = stage(frame)
    portrait = speaker(frame)
    watch(playback.playing, playing => {
      if (playing) loop.add(running)
      else loop.drop(running)
      place()
    }, { immediate: true })
    watch([stop, playback.stepped, loop.paused], place)
  })
  onBeforeUnmount(() => {
    loop.drop(running)
    showing?.dispose()
    portrait?.dispose()
  })
}
