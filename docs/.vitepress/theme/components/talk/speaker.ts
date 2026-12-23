import { useMutationObserver } from '@vueuse/core'

import { share } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { OUTLINE } from '../../../../classroom/presentations/2.0/talk/outline.ts'
import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import { Corner, ENTRANCE } from '../../../../classroom/presentations/corner/corner.ts'
import type * as rings from '../../../../classroom/presentations/corner/rings.ts'
import { RECORDING } from '../../../lib/shared/talk/recording/recorded.ts'
import { ringsOf } from './recorded-rings.ts'

/** How long before a speaker lands the one in the corner starts to leave. */
const HANDOVER = ENTRANCE.exit + 0.15 + ENTRANCE.lead

/**
 * The second of the recording at which each slide's portrait stands whole, one
 * for each slide in order, close to 1.75 s after the slide's first word.
 */
const LANDS = [4.5, 35.55, 83.55, 114.305, 150.95, 202.925, 239.583, 286.098, 332.337, 386.127, 440.387, 495.297, 563.5]

/**
 * The recorded talk's voice rings, a take for each slide, empty until its rings
 * are read. A later take's rings show once the portrait before it has left, so
 * no ring prints over a leaving speaker.
 */
function takes(): rings.Recorded {
  return {
    takes: LANDS.map((land, index) => ({
      shown: index ? land - HANDOVER + ENTRANCE.exit : 0,
      waves: []
    }))
  }
}

/**
 * Reads the take of `slide` into `recorded` and draws the corner's frame again,
 * since a paused one draws no other. A take that fails to load has no rings
 * until its slide is next reached.
 */
async function hear(corner: Corner, recorded: rings.Recorded, slide: number): Promise<void> {
  const take = recorded.takes[slide]
  if (!take || take.waves.length > 0) return
  try {
    take.waves = await ringsOf(slide)
  } catch {
    return
  }
  corner.frame(corner.clock * 1000)
}

/**
 * The previous portrait stays past the slide change, leaving `HANDOVER` before
 * the new one lands, and the slide's speaker gathers, the same person included.
 */
function enter(corner: Corner, index: number, seconds: number): void {
  const previous = OUTLINE[index - 1]
  const land = LANDS[index]!
  corner.clock = seconds
  if (previous) corner.set(previous.speaker)
  corner.enter(OUTLINE[index]!.speaker, land, previous ? land - HANDOVER : null)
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
  const recorded = takes()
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
      scheme.stop()
      corner.dispose()
    },

    place(slide: number, seconds: number, playing: boolean, audio: HTMLAudioElement | undefined, stepped = false) {
      const animate = playing && !loop.paused()
      const follows = !stepped && !loop.paused() && (playing || seconds > 0)
      if (moving !== animate || timed !== follows || player !== audio) {
        reset()
        player = audio
        moving = animate
        timed = follows
      }
      if (index !== slide) {
        index = slide
        // A slide opens on the take before it, which shows until the portrait has left.
        void hear(corner, recorded, slide - 1)
        void hear(corner, recorded, slide)
        if (follows) enter(corner, slide, seconds)
        else corner.set(OUTLINE[slide]!.speaker)
      }
      corner.voice = follows && audio ? recorded : null
      corner.frame(seconds * 1000)
      const end = (RECORDING.voices?.[slide]?.[1] ?? RECORDING.duration) + (OUTLINE[slide]!.rest ?? 0)
      const closing = slide === OUTLINE.length - 1 && !stepped && !loop.paused()
      corner.fade(closing ? 1 - share((seconds - end) * 1000, 900, 1600) : 1)
    },

    reset
  }
}
