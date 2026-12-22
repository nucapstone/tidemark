import { useMutationObserver } from '@vueuse/core'

import { share } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { SLIDES } from '../../../../classroom/presentations/2.0/talk/slides.ts'
import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import { Corner, ENTRANCE } from '../../../../classroom/presentations/corner/corner.ts'
import { RECORDING } from '../../../lib/shared/talk/recorded.ts'
import { recordedVoice } from './recorded-voice.ts'

/** How long before a speaker lands the one in the corner starts to leave. */
const HANDOVER = ENTRANCE.exit + 0.15 + ENTRANCE.lead

/**
 * The second of the recording at which each slide's portrait stands whole, read
 * off the talk's video, close to 1.75 s after the slide's first word.
 */
const LANDS = [4.5, 35.55, 83.55, 114.29, 150.95, 202.91, 239.6, 286.1, 332.32, 386.11, 440.37, 495.28, 563.5]

/**
 * The previous portrait stays past the slide change until the video's leaves,
 * and the slide's speaker gathers, the same person included.
 */
function enter(corner: Corner, index: number, seconds: number): void {
  const previous = SLIDES[index - 1]
  const land = LANDS[index]!
  corner.clock = seconds
  if (previous) corner.set(previous.speaker)
  corner.enter(SLIDES[index]!.speaker, land, previous ? land - HANDOVER : null)
}

/**
 * The recorded talk drives one corner from the audio clock, and a paused one
 * stands as the recording does at that second. Waves already printed travel on
 * between voices and seeking drops their history, while a stepped beat and
 * reduced motion hold the slide's speaker at rest, as does the unplayed talk.
 */
export function speaker(host: HTMLElement) {
  const corner = new Corner(host, true)
  const scheme = useMutationObserver(document.documentElement, () => corner.restyle(), { attributeFilter: ['class'] })
  let feed: ReturnType<typeof recordedVoice>
  let player: HTMLAudioElement | undefined
  let index = -1
  let moving = false
  let timed = false
  const reset = (): void => {
    index = -1
    corner.reset()
    if (feed) feed.voice.level = 0
  }
  return {
    dispose() {
      scheme.stop()
      feed?.close()
      corner.dispose()
    },

    place(slide: number, seconds: number, playing: boolean, audio: HTMLAudioElement | undefined, stepped = false) {
      const animate = playing && !loop.paused()
      const follows = !stepped && !loop.paused() && (playing || seconds > 0)
      if (moving !== animate || timed !== follows || player !== audio) {
        reset()
        feed?.close()
        player = audio
        feed = animate && audio ? recordedVoice(audio) : undefined
        moving = animate
        timed = follows
      }
      if (index !== slide) {
        index = slide
        if (follows) enter(corner, slide, seconds)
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
