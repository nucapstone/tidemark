import { useMutationObserver } from '@vueuse/core'

import { share } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { SLIDES } from '../../../../classroom/presentations/2.0/talk/slides.ts'
import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import { Corner, ENTRANCE } from '../../../../classroom/presentations/corner/corner.ts'
import { RECORDING } from '../../../lib/shared/talk/recorded.ts'
import { type Recorded, recordedVoice } from './recorded-voice.ts'

/** How long before a speaker lands the one in the corner starts to leave. */
const HANDOVER = ENTRANCE.exit + 0.15 + ENTRANCE.lead

/**
 * The second of the recording at which each slide's portrait stands whole, read
 * off the talk's video, close to 1.75 s after the slide's first word.
 */
const LANDS = [
  4.5, 35.567, 83.55, 114.305, 150.95, 202.925, 239.583, 286.098, 332.337, 386.127, 440.387, 495.297, 563.5
]

/**
 * The spans of the recording the rings follow, each later one opening once the
 * portrait before it has left, so no ring prints over a leaving speaker.
 */
const SPOKEN = (RECORDING.voices ?? []).map(([from, to], index) => [
  index ? Math.max(from!, LANDS[index]! - HANDOVER + ENTRANCE.exit) : from!,
  to!
])

/** The takes the recording states a loudness for, one for each span. */
const TAKES = (RECORDING.loudness ?? []).map((loudness, index) => ({ lands: LANDS[index]!, loudness }))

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
 * Draws `corner` again once `voice` is measured, where it is still the one
 * `held`, since a paused page draws only once.
 */
async function redraw(corner: Corner, voice: Recorded, held: () => Recorded | undefined): Promise<void> {
  await voice.loaded
  if (held() === voice) corner.frame(corner.clock * 1000)
}

/**
 * The recorded talk drives one corner from the audio clock, and a paused one
 * stands as the recording does at that second, its rings included. A stepped
 * beat and reduced motion hold the slide's speaker at rest, as does the
 * unplayed talk.
 */
export function speaker(host: HTMLElement) {
  const corner = new Corner(host, true)
  const scheme = useMutationObserver(document.documentElement, () => corner.restyle(), { attributeFilter: ['class'] })
  let feed: Recorded | undefined
  let player: HTMLAudioElement | undefined
  let index = -1
  let moving = false
  let timed = false
  const reset = (): void => {
    index = -1
    corner.reset()
  }
  return {
    dispose() {
      feed = undefined
      scheme.stop()
      corner.dispose()
    },

    place(slide: number, seconds: number, playing: boolean, audio: HTMLAudioElement | undefined, stepped = false) {
      const animate = playing && !loop.paused()
      const follows = !stepped && !loop.paused() && (playing || seconds > 0)
      if (moving !== animate || timed !== follows || player !== audio) {
        reset()
        player = audio
        feed = undefined
        moving = animate
        timed = follows
      }
      if (index !== slide) {
        index = slide
        if (follows) enter(corner, slide, seconds)
        else corner.set(SLIDES[slide]!.speaker)
      }
      // A player takes a moment to choose its source, and has no voice before it does.
      if (follows && audio) {
        feed ??= recordedVoice(audio, SPOKEN, TAKES)
        if (feed && !feed.ready) void redraw(corner, feed, () => feed)
      }
      corner.voice = feed ?? null
      corner.frame(seconds * 1000)
      const end = (RECORDING.voices?.[slide]?.[1] ?? RECORDING.duration) + (SLIDES[slide]!.rest ?? 0)
      const closing = slide === SLIDES.length - 1 && !stepped && !loop.paused()
      corner.fade(closing ? 1 - share((seconds - end) * 1000, 900, 1600) : 1)
    },

    reset
  }
}
