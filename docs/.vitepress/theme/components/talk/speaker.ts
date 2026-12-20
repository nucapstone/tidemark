import { useMutationObserver } from '@vueuse/core'

import { share }            from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { SLIDES }           from '../../../../classroom/presentations/2.0/talk/slides.ts'
import * as loop            from '../../../../classroom/presentations/beats/loop.ts'
import { Corner, ENTRANCE } from '../../../../classroom/presentations/corner/corner.ts'
import { RECORDING }        from '../../../lib/shared/talk/recorded.ts'
import { disposeRecordedVoice, recordedVoice } from './recorded-voice.ts'

/**
 * The previous portrait leaves on the chapter boundary. The incoming one
 * gathers on the first word, once the outgoing speaker has had time to leave.
 */
function enter(corner: Corner, index: number, seconds: number): void {
  const previous = SLIDES[index - 1]
  const start    = RECORDING.slides[index]![0]!
  const first    = RECORDING.voices?.[index]?.[0] ?? start
  const land     = Math.max(first, previous ? start + ENTRANCE.exit + 0.15 : start) + ENTRANCE.lead
  corner.clock = seconds
  if (previous) corner.set(previous.speaker)
  corner.enter(SLIDES[index]!.speaker, land, previous ? start : null)
}

/**
 * The recorded talk drives one corner from the audio clock. Waves already
 * printed travel on between voices. Seeking drops their history, while a
 * paused figure and reduced motion hold the speaker at rest.
 */
export function speaker(host: HTMLElement) {
  const corner = new Corner(host, true)
  const scheme = useMutationObserver(document.documentElement, () => { corner.restyle() }, {
    attributeFilter: ['class']
  })
  let feed: ReturnType<typeof recordedVoice>
  let player: HTMLAudioElement | undefined
  let index = -1
  let moving = false
  const reset = (): void => {
    index = -1
    corner.reset()
    if (feed) feed.voice.level = 0
  }
  return {
    dispose() {
      scheme.stop()
      feed?.close()
      if (player) disposeRecordedVoice(player)
      corner.dispose()
    },

    place(slide: number, seconds: number, playing: boolean, audio: HTMLAudioElement | undefined, stepped = false) {
      const animate = playing && !loop.paused()
      if (moving !== animate || player !== audio) {
        reset()
        feed?.close()
        if (player && player !== audio) disposeRecordedVoice(player)
        player = audio
        feed = animate && audio ? recordedVoice(audio) : undefined
        moving = animate
      }
      if (index !== slide) {
        index = slide
        if (moving) enter(corner, slide, seconds)
        else corner.set(SLIDES[slide]!.speaker)
      }
      const voice = RECORDING.voices?.[slide]
      const heard = voice && seconds >= voice[0]! && seconds < voice[1]!
      corner.voice = heard && feed ? feed.voice : null
      corner.frame(seconds * 1000)
      const end = (voice?.[1] ?? RECORDING.duration) + (SLIDES[slide]!.rest ?? 0)
      const closing = slide === SLIDES.length - 1 && !stepped && !loop.paused()
      corner.fade(closing ? 1 - share((seconds - end) * 1000, 1200, 1900) : 1)
    },

    reset
  }
}
