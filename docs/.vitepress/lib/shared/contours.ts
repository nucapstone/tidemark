import { type Along, DEPTHS, type Depths } from './schemas.ts'
import { TAU, clamp, range, trail }        from './svg.ts'

export interface View {
  addEventListener      : (name: string, run: () => void, held?: { passive: boolean }) => void
  cancelAnimationFrame  : (frame: number) => void
  innerHeight           : number
  removeEventListener   : (name: string, run: () => void) => void
  requestAnimationFrame : (run: (now: number) => void) => number
  scrollY               : number
}

/**
 * The water surface at one point across the span, between one at a full crest
 * and minus one at a full trough.
 *
 * Args:
 *   fraction : How far across the span the point sits, from zero to one.
 *   phase    : Where the surface has traveled to, in radians.
 *   stretch  : How much longer this line's runs are than the shallowest line's.
 *   spec     : The contours the surface belongs to.
 */
const surfaceAt = (fraction: number, phase: number, stretch: number, spec: Depths): number =>
  spec.ripples.reduce((sum, ripple) =>
    sum + ripple.height * Math.sin(fraction * ripple.waves * stretch * TAU + phase * ripple.speed), 0)
  / spec.ripples.reduce((sum, ripple) => sum + ripple.height, 0)

const along = ([first, each]: Along, index: number): number => first + each * index

/**
 * One contour, sampled across the span. Water moves whether or not a reader
 * does, so the roll runs on its own clock, and scrolling carries the whole
 * surface across the screen on top of that, the shallowest line traveling
 * furthest, which is what puts a reader's hand on the water.
 *
 * Args:
 *   index  : Which contour, counted from the shallowest, which sits highest.
 *   travel : How many windows of the page the reader has scrolled past.
 *   roll   : How many turns the water has made since the page opened.
 *   spec   : The plate the contours are drawn on.
 */
export function contourAt(index: number, travel: number, roll: number, spec: Depths = DEPTHS): string {
  const turn  = roll * TAU
  const apart = (index - (spec.lines - 1) / 2) * (spec.apart + spec.opening * clamp(travel / spec.run))
  const swell = along(spec.swell, index) + spec.sway.height * Math.sin(turn + index * spec.sway.lean)
  const drift = spec.drift.height * Math.sin(turn * spec.drift.rate + index * spec.drift.lean)
  const phase = turn * along(spec.rate, index) + along(spec.lag, index)
              - travel * TAU * along(spec.carry, index)
  const mid   = spec.height * spec.base + apart + drift

  return trail(range(0, spec.span, spec.step).map(x =>
    [x, mid + swell * surfaceAt(x / spec.span, phase, along(spec.stretch, index), spec)]))
}

export const contoursAt = (travel: number, roll: number, spec: Depths = DEPTHS): string[] =>
  range(0, spec.lines - 1, 1).map(index => contourAt(index, travel, roll, spec))

/**
 * Drives the backdrop from two things at once, a clock for the roll of the
 * water itself and the scroll for how far the whole surface has been carried
 * across, so a page with little to scroll still reads as water and every
 * movement of the wheel moves it. A scroll is read at most once a frame,
 * however many events the browser sends.
 *
 * Args:
 *   view  : The window the backdrop reads its scroll and its frames from.
 *   write : Takes the scroll and the roll each time either of them moves.
 *   spec  : The contours whose clock the roll keeps.
 */
export function driving(
  view  : View,
  write : (travel: number, roll: number) => void,
  spec  : Depths = DEPTHS
): { start: () => void, stop: () => void } {
  let frame   = 0
  let pending = false
  let travel  = 0
  let roll    = 0

  const read = (): void => {
    pending = false
    travel = view.scrollY / view.innerHeight
    write(travel, roll)
  }

  const follow = (): void => {
    if (pending) return
    pending = true
    view.requestAnimationFrame(read)
  }

  const turn = (now: number): void => {
    roll = now / spec.period
    write(travel, roll)
    frame = view.requestAnimationFrame(turn)
  }

  return {
    start: () => {
      read()
      view.addEventListener('scroll', follow, { passive: true })
      frame = view.requestAnimationFrame(turn)
    },
    stop: () => {
      view.removeEventListener('scroll', follow)
      view.cancelAnimationFrame(frame)
    }
  }
}

/**
 * The weight one contour carries. The shallowest keeps the project's own blue
 * and the width that picks it out from the rest, and every line sits near
 * enough to the paper that the type read over it never has to compete.
 */
export const inkAt = (index: number, spec: Depths = DEPTHS): { opacity: number, width: number } => index === 0
  ? spec.ink.lead
  : { ...spec.ink.rest, opacity: spec.ink.rest.opacity - (index - 1) * spec.ink.fade }
