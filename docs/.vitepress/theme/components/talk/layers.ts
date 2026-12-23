import type { Drawing } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { CLOSING_CUE } from '../../../../classroom/presentations/2.0/cues/closing.ts'
import { OPENING_CUE } from '../../../../classroom/presentations/2.0/cues/opening.ts'
import { TURNS } from '../../../../classroom/presentations/2.0/transitions/turns.ts'
import { Scene } from '../../../../classroom/presentations/beats/scene.ts'
import { ClockedBeat } from '../../../../classroom/presentations/deck/hold.ts'
import { settle, veilIn } from '../../../../classroom/presentations/transition/transition.ts'
import { RECORDING } from '../../../lib/shared/talk/recording/recorded.ts'
import { drawings } from './drawings.ts'
import { CHAPTERS, localTime } from './stops.ts'

/**
 * The indexes of the slides whose first beat runs from the start of their
 * chapter, under the transition into them, which only slide 7 does.
 */
const DRAWN_UNDER_TRANSITION: ReadonlySet<number> = new Set([6])

/**
 * The indexes of the slides built only at the change out of them. Slide 1's
 * portraits are resampled differently on a layer held from earlier.
 */
const BUILT_AT_THE_CHANGE: ReadonlySet<number> = new Set([0])

/**
 * A layer carries one slide. Unlike the standalone step-through, the page
 * sends each drawing its frame from the audio playhead, so even a backward
 * seek inside a beat draws the same moment as playing through it.
 */
function layerIn(host: HTMLElement, index: number) {
  const { recording, slide } = drawings.at(index)
  const layer = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  host.append(layer)
  const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)
  const folio = index > 0 && index < CHAPTERS.length - 1 ? index + 1 : null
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
  const lead = TURNS[index - 1]?.[1] ?? OPENING_CUE.reveal
  return Math.max(RECORDING.voices?.[index]?.[0] ?? start, start + lead / 1000)
}

/**
 * Whether the change into the slide at `index` can be drawn, which takes the
 * slide before it. The first slide has none.
 */
export const changeHeld = (index: number): boolean => drawings.holds(index - 1)

/**
 * The closing drawn over `current`, with the speaker's portrait and stamp set
 * under its water, so the wave runs over them, and the voice rings hidden.
 * Disposing it puts both back.
 */
export function closingOver(host: HTMLElement, current: Layer): Drawing {
  const drawing = CLOSING_CUE.draw(current.scene.svg)
  const corner = host.querySelector<SVGSVGElement>('.tk-corner')
  if (!corner) return drawing
  const rings = host.querySelector<HTMLCanvasElement>('.tk-rings')
  const next = corner.nextSibling
  current.scene.svg.querySelector('[data-water]')!.before(corner)
  if (rings) rings.style.visibility = 'hidden'
  return {
    dispose() {
      // A corner disposed of first stays gone.
      if (corner.parentNode) host.insertBefore(corner, next?.parentNode === host ? next : null)
      if (rings) rings.style.visibility = ''
      drawing.dispose()
    },
    frame: drawing.frame
  }
}

/**
 * Reconstructs both sides of an incoming transition even when the reader
 * jumped straight into it, building the outgoing slide where none was `held`.
 * The recording already contains the sound.
 */
function handoff(host: HTMLElement, current: Layer, held?: Layer): Drawing {
  const take = drawings.at(current.index).take!
  const previous = held ?? layerIn(host, current.index - 1)
  previous.layer.setAttribute('aria-hidden', 'true')
  previous.layer.style.zIndex = '1'
  current.layer.style.zIndex = '2'
  const last = previous.scene.last
  // The take runs on past its last word until the change starts, and is held where it stands then.
  const stands = localTime({ beat: last, slide: previous.index }, RECORDING.slides[current.index]![0])
  previous.scene.go(last, true, stands * 1000)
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

/**
 * Holds the slide before the one on the stage, hidden, for the transition into
 * it, since building a slide can freeze the page: either the layer the playhead
 * has just left, or one built once a frame has painted, ahead of a press.
 */
export function outgoing(host: HTMLElement) {
  let held: Layer | undefined
  let frame = 0
  const keep = (layer: Layer): void => {
    if (BUILT_AT_THE_CHANGE.has(layer.index)) {
      layer.dispose()
      return
    }
    layer.clocked.end()
    // Hidden rather than undisplayed, since the slide measures its own words.
    layer.layer.style.visibility = 'hidden'
    layer.layer.setAttribute('aria-hidden', 'true')
    held = layer
  }
  const take = (): Layer | undefined => {
    cancelAnimationFrame(frame)
    frame = 0
    const layer = held
    held = undefined
    if (layer) layer.layer.style.visibility = ''
    return layer
  }
  const drop = (): void => take()?.dispose()
  const prepare = (index: number): void => {
    if (held || frame || BUILT_AT_THE_CHANGE.has(index)) return
    // The second frame begins once the first has painted.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0
        keep(layerIn(host, index))
      })
    })
  }
  return {
    drop,
    enter(index: number, left?: Layer): Layer {
      drop()
      const entered = layerIn(host, index)
      if (left?.index === index - 1) keep(left)
      else left?.dispose()
      return entered
    },
    into: (current: Layer): Drawing => handoff(host, current, take()),
    /** Prepares the slide before `index` where a press of Play can draw the transition into it. */
    ready(index: number, pressable: boolean): void {
      if (pressable && changeHeld(index)) prepare(index - 1)
      else drop()
    }
  }
}

/**
 * Starts what the slide after the one at `index` draws ahead of itself.
 */
export function readyNext(index: number): void {
  drawings.ahead(index + 1)
}

export type Outgoing = ReturnType<typeof outgoing>
