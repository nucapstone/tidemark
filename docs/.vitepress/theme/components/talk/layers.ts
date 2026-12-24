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
 * The seconds before its change at which a slide in `BUILT_AHEAD` is built.
 */
const AHEAD = 3

/**
 * The indexes of the slides built during the slide before them, since building
 * one in the first frame of the change into it freezes that frame.
 */
const BUILT_AHEAD: ReadonlySet<number> = new Set([4, 5])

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
 * The indexes of the slides that stand on their first moment while the change
 * brings them in, each composited for the length of it and drawn again only once
 * its clock moves, which only slide 6 is. One built ahead is painted ahead too.
 */
export const STILL_UNDER_CHANGE: ReadonlySet<number> = new Set([5])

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
  // Set before any style is read, so a layer painted ahead stays composited.
  if (STILL_UNDER_CHANGE.has(current.index)) current.layer.style.willChange = 'transform'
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
      current.layer.style.willChange = ''
      previous.dispose()
      veil.remove()
    },

    frame(ms) {
      draw(ms / take.duration, current.layer, previous.layer)
    }
  }
}

/**
 * Hides a layer the stage holds for a change.
 */
function hide({ layer }: Layer): void {
  // Hidden rather than undisplayed, since the slide measures its own words.
  layer.style.visibility = 'hidden'
  layer.setAttribute('aria-hidden', 'true')
}

/**
 * Holds a layer under the slide on the stage, composited and too faint to see,
 * so the page paints it before the change into it.
 */
function paintUnder({ layer }: Layer): void {
  // WebKit paints a layer only once its opacity is above zero.
  Object.assign(layer.style, { opacity: '0.001', willChange: 'transform', zIndex: '-1' })
  layer.toggleAttribute('inert', true)
  layer.setAttribute('aria-hidden', 'true')
}

/**
 * Shows a layer held ahead, leaving any compositing layer it has to the change
 * that draws it.
 */
function uncover({ layer }: Layer): void {
  Object.assign(layer.style, { opacity: '', visibility: '', zIndex: '' })
  layer.removeAttribute('inert')
  layer.removeAttribute('aria-hidden')
}

/**
 * Holds a slide in `BUILT_AHEAD` from `AHEAD` seconds before the change into
 * it: hidden, or painted out of sight where it stands still under that change.
 */
function arriving(host: HTMLElement) {
  let coming: Layer | undefined
  // The layer held here and since entered, which no change has drawn.
  let entered: Layer | undefined
  const forget = (): void => {
    coming?.dispose()
    coming = undefined
  }
  return {
    /** The slide at `index`, shown, which is the one held where it is that slide. */
    arrive(index: number): Layer {
      if (coming?.index !== index) {
        forget()
        return layerIn(host, index)
      }
      entered = coming
      coming = undefined
      uncover(entered)
      return entered
    },
    /** Builds the slide at `index` out of sight once its change is `AHEAD` seconds off. */
    early(index: number, seconds: number): void {
      if (coming || !BUILT_AHEAD.has(index) || !drawings.holds(index)) return
      if (RECORDING.slides[index]![0]! - seconds > AHEAD) return
      coming = layerIn(host, index)
      if (STILL_UNDER_CHANGE.has(index)) paintUnder(coming)
      else hide(coming)
    },
    forget,
    /** Takes back the compositing layer of the slide entered from here. */
    settle(): void {
      if (entered) entered.layer.style.willChange = ''
      entered = undefined
    }
  }
}

/**
 * Holds the slide before the one on the stage, hidden, for the transition into
 * it, since building a slide can freeze the page: either the layer the playhead
 * has just left, or one built once a frame has painted, ahead of a press. A
 * slide in `BUILT_AHEAD` is also held, out of sight, ahead of the change into it.
 */
export function outgoing(host: HTMLElement) {
  const ahead = arriving(host)
  let held: Layer | undefined
  let frame = 0
  const keep = (layer: Layer): void => {
    if (BUILT_AT_THE_CHANGE.has(layer.index)) return layer.dispose()
    layer.clocked.end()
    hide(layer)
    held = layer
  }
  const take = (): Layer | undefined => {
    cancelAnimationFrame(frame)
    frame = 0
    const layer = held
    held = undefined
    if (layer) layer.layer.style.visibility = ''
    ahead.settle()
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
    early: ahead.early,
    enter(index: number, left?: Layer): Layer {
      drop()
      const entered = ahead.arrive(index)
      if (left?.index === index - 1) keep(left)
      else left?.dispose()
      return entered
    },
    forget: ahead.forget,
    into: (current: Layer): Drawing => handoff(host, current, take()),
    /** Prepares the slide before `index` where a press of Play can draw the transition into it. */
    ready(index: number, pressable: boolean): void {
      ahead.settle()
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
