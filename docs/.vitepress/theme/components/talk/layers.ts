import type { Drawing } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { OPENING_CUE } from '../../../../classroom/presentations/2.0/cues/opening.ts'
import { SLIDES } from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../classroom/presentations/2.0/transitions/transitions.ts'
import { Scene } from '../../../../classroom/presentations/beats/scene.ts'
import { ClockedBeat } from '../../../../classroom/presentations/deck/hold.ts'
import { settle, veilIn } from '../../../../classroom/presentations/transition/transition.ts'
import { RECORDING } from '../../../lib/shared/talk/recorded.ts'

/**
 * The indexes of the slides whose first beat runs from the start of their
 * chapter, under the transition into them, as the video plays slide 7.
 */
const DRAWN_UNDER_TRANSITION: ReadonlySet<number> = new Set([6])

/**
 * A layer carries one slide. Unlike the standalone step-through, the page
 * sends each drawing its frame from the audio playhead, so even a backward
 * seek inside a beat draws the same moment as playing through it.
 */
export function layerIn(host: HTMLElement, index: number) {
  const { recording, slide } = SLIDES[index]!
  const layer = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  host.append(layer)
  const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)
  const folio = index > 0 && index < SLIDES.length - 1 ? index + 1 : null
  const scene = new Scene(layer, slide, { elapsed, folio })
  return {
    clocked: new ClockedBeat(scene),
    index,
    layer,
    scene,
    dispose() {
      scene.dispose()
      layer.remove()
    }
  }
}

export type Layer = ReturnType<typeof layerIn>

/**
 * The second of the recording at which a slide's first beat begins, once the
 * transition into it has ended, or the opening cue has started to uncover it,
 * and its voice has started. A slide in `DRAWN_UNDER_TRANSITION` begins with
 * its chapter.
 */
export function firstBeatAt(index: number): number {
  const start = RECORDING.slides[index]![0]!
  if (DRAWN_UNDER_TRANSITION.has(index)) return start
  const lead = GAPS[index - 1]?.duration ?? OPENING_CUE.reveal
  return Math.max(RECORDING.voices?.[index]?.[0] ?? start, start + lead / 1000)
}

/**
 * Reconstructs both sides of an incoming transition even when the reader
 * jumped straight into it. The recording already contains the sound.
 */
export function handoff(host: HTMLElement, current: Layer): Drawing {
  const take = GAPS[current.index - 1]!
  const previous = layerIn(host, current.index - 1)
  previous.layer.setAttribute('aria-hidden', 'true')
  previous.layer.style.zIndex = '1'
  current.layer.style.zIndex = '2'
  previous.scene.go(previous.scene.last, true, SLIDES[previous.index]!.recording.total * 1000)
  const veil = veilIn(host)
  const draw = take.draw(veil)
  return {
    dispose() {
      settle(draw, current.layer, previous.layer)
      previous.dispose()
      veil.remove()
    },

    frame(ms) {
      draw(ms / take.duration, current.layer, previous.layer)
    }
  }
}
