import { useEventListener, useRafFn } from '@vueuse/core'

import { ticking }       from './frames.ts'
import * as frontSchemas from './schemas.ts'
import { TIMING }        from './strip/schemas.ts'
import type { Along }    from '../drawing/schemas.ts'
import * as svg          from '../svg.ts'

const along = ([first, each]: Along, index: number): number => first + each * index

/**
 * The water surface at one point across the span, between the height of every
 * ripple together at a full crest and minus that at a full trough.
 *
 * Args:
 *   fraction : How far across the span the point sits, from zero to one.
 *   phase    : Where the surface has traveled to, in radians.
 *   stretch  : How much longer this line's runs are than the shallowest line's.
 *   spec     : The contours the surface belongs to.
 */
const surfaceAt = (fraction: number, phase: number, stretch: number, spec: frontSchemas.Depths): number =>
  spec.ripples.reduce((sum, ripple) =>
    sum + ripple.height * Math.sin(fraction * ripple.waves * stretch * svg.TAU + phase * ripple.speed), 0)

/**
 * One contour, sampled across the span. The roll runs on its own clock, and
 * scrolling carries the surface across on top of it, the shallowest line
 * furthest.
 *
 * Args:
 *   index  : Which contour, counted from the shallowest.
 *   travel : How many windows of the page the reader has scrolled past.
 *   roll   : How many turns the water has made since the page opened.
 *   spec   : The contours the line belongs to.
 */
export function contourAt(
  index  : number,
  travel : number,
  roll   : number,
  spec   : frontSchemas.Depths = frontSchemas.DEPTHS
): svg.Point[] {
  const turn  = roll * svg.TAU
  const apart = (index - (spec.lines - 1) / 2) * (spec.apart + spec.opening * svg.clamp(travel / spec.run))
  const swell = along(spec.swell, index) + spec.sway.height * Math.sin(turn + index * spec.sway.lean)
  const drift = spec.drift.height * Math.sin(turn * spec.drift.rate + index * spec.drift.lean)
  const phase = turn * along(spec.rate, index) + along(spec.lag, index)
              - travel * svg.TAU * along(spec.carry, index)
  const mid     = spec.height * spec.base + apart + drift
  const stretch = along(spec.stretch, index)
  const whole   = spec.ripples.reduce((sum, ripple) => sum + ripple.height, 0)

  return svg.sampled(0, spec.span, spec.step, x =>
    mid + swell * (surfaceAt(x / spec.span, phase, stretch, spec) / whole))
}

export const contoursAt = (
  travel : number,
  roll   : number,
  spec   : frontSchemas.Depths = frontSchemas.DEPTHS
): string[] => svg.range(0, spec.lines - 1, 1).map(index => svg.trail(contourAt(index, travel, roll, spec)))

/**
 * Drives the backdrop from a clock for the water's roll and from the scroll for
 * how far the surface has been carried, handing both to `write` whenever either
 * moves and reading a scroll at most once a frame. The roll adds up the time
 * each frame of the clock covers, so the water stopped and started again rolls
 * on from where it stood. A window standing no height, as a frame the page
 * hides does, leaves the surface carried as far as it last was.
 */
export function driving(
  view  : Window,
  write : (travel: number, roll: number) => void,
  spec  : frontSchemas.Depths = frontSchemas.DEPTHS
): { start: () => void, stop: () => void } {
  let travel = 0
  let roll   = 0
  let unlisten: (() => void) | undefined

  const read = (): void => {
    if (view.innerHeight > 0) travel = view.scrollY / view.innerHeight
    write(travel, roll)
  }
  const follow = useRafFn(read, { immediate: false, once: true, window: view })
  const clock  = ticking(seconds => {
    roll += seconds * 1000 / spec.period
    write(travel, roll)
  }, view, TIMING, spec.fps)

  return {
    start: () => {
      read()
      unlisten = useEventListener(view, 'scroll', follow.resume, { passive: true })
      clock.start()
    },

    stop: () => {
      unlisten?.()
      follow.pause()
      clock.stop()
    }
  }
}

/**
 * The ink one contour is drawn in. The shallowest takes the link's blue and
 * the width that picks it out from the rest, and every line sits near enough
 * to the paper that the type read over it never has to compete.
 */
export const inkAt = (index: number, spec: frontSchemas.Depths = frontSchemas.DEPTHS): frontSchemas.Ink =>
  index === 0
    ? spec.ink.lead
    : { ...spec.ink.rest, opacity: spec.ink.rest.opacity - (index - 1) * spec.ink.fade }
