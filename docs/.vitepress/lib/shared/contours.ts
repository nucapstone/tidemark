import { fmt, range } from './svg.ts'

/** The plate the contours are drawn on, which stretches to whatever the hero is wide. */
export interface Depths {
  height : number
  lines  : number
  span   : number
  step   : number
}

/** The part of a window this backdrop reads, which a test hands it in place of the real one. */
export interface View {
  addEventListener      : (name: string, run: () => void, held?: { passive: boolean }) => void
  cancelAnimationFrame  : (frame: number) => void
  innerHeight           : number
  removeEventListener   : (name: string, run: () => void) => void
  requestAnimationFrame : (run: (now: number) => void) => number
  scrollY               : number
}

export const DEPTHS: Depths = { height: 420, lines: 5, span: 1200, step: 10 }

/** Where the set centers on its own plate, which the splash seats at the foot of the screen. */
const BASE = 0.59

/** How many windows of scrolling open the set as far apart as it goes. */
const RUN = 1.6

/**
 * The three runs that add up to one water surface. No two share a length or a
 * rate, and one of them travels against the other two, so the surface never
 * repeats inside a turn the way a single wave would.
 */
const RIPPLES = [
  { height: 1, speed: 1, waves: 3.6 },
  { height: 0.45, speed: -0.62, waves: 6.1 },
  { height: 0.2, speed: 1.75, waves: 10.4 }
] as const

const REACH = RIPPLES.reduce((sum, ripple) => sum + ripple.height, 0)

/** How long the water takes to make one turn, which is slow enough to read as a swell. */
const TURN = 24_000

/**
 * The water surface at one point across the span, between one at a full crest
 * and minus one at a full trough.
 *
 * Args:
 *   fraction : How far across the span the point sits, from zero to one.
 *   phase    : Where the surface has traveled to, in radians.
 *   stretch  : How much longer this line's runs are than the shallowest line's.
 */
const surfaceAt = (fraction: number, phase: number, stretch: number): number =>
  RIPPLES.reduce((sum, ripple) => sum
    + ripple.height * Math.sin(fraction * ripple.waves * stretch * Math.PI * 2 + phase * ripple.speed), 0) / REACH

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
  const turn  = roll * Math.PI * 2
  const open  = Math.min(1, Math.max(0, travel) / RUN)
  const apart = (index - (spec.lines - 1) / 2) * (30 + 14 * open)
  const swell = 30 - index * 1.3 + 6 * Math.sin(turn + index * 0.4)
  const drift = 9 * Math.sin(turn * 0.7 + index * 0.3)
  const phase = turn * (1 + index * 0.07) + index * 0.8 - travel * Math.PI * 2 * (1.5 - index * 0.15)
  const mid   = spec.height * BASE + apart + drift

  return range(0, spec.span, spec.step)
    .map((x, step) =>
      `${step ? 'L' : 'M'}${fmt(x)} ${fmt(mid + swell * surfaceAt(x / spec.span, phase, 1 + index * 0.03))}`)
    .join(' ')
}

/** Every contour at one point in the scroll and the roll, which is what the splash draws. */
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
 */
export function driving(
  view  : View,
  write : (travel: number, roll: number) => void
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
    roll = now / TURN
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
export const inkAt = (index: number): { opacity: number, width: number } => index === 0
  ? { opacity: 0.4, width: 2.4 }
  : { opacity: 0.26 - (index - 1) * 0.025, width: 1.3 }
