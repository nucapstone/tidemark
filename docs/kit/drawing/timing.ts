import { easeCubicInOut, easeCubicOut, easePolyOut, easeSinInOut } from 'd3-ease'

import values    from '../manifest/paged.json' with { type: 'json' }
import { clamp } from './svg.ts'

/**
 * The site's glide, as the four points of its cubic Bézier, which a count that
 * glides reads whole.
 */
export const CURVE     = values.glide as [number, number, number, number]
/**
 * How long each kind of motion on the site runs, in milliseconds, as
 * `Durations` in `tidemark.site.identity.values` declares and describes each.
 */
export const DURATIONS = values.durations
/**
 * The curve written as the timing function the sheets and the Web Animations
 * API read, which the sheets read as `--tm-glide`.
 */
export const EASED     = values.properties.glide
/**
 * How long the site waits before it acts, in milliseconds, as `Pauses` in
 * `tidemark.site.identity.values` declares and describes each.
 */
export const PAUSES    = values.pauses
/**
 * The half cosine a calm reveal eases along, written as the timing function the
 * sheets and the Web Animations API read, which the sheets read as
 * `--tm-sine`.
 */
export const SINE      = values.properties.sine

/**
 * How far a motion easing in and out along the cube has come a share `u` of
 * the way through.
 */
export const cubicInOut = (u: number): number => easeCubicInOut(clamp(u))

/**
 * How far a motion easing out along the cube has come a share `u` of the way
 * through, so it sets off fast and lands softly.
 */
export const cubicOut = (u: number): number => easeCubicOut(clamp(u))

/**
 * The curve easing out along the fourth power, as d3-ease writes it.
 */
const QUARTIC = easePolyOut.exponent(4)

/**
 * How far a motion easing out along the fourth power has come a share `u` of
 * the way through, so it sets off fast and lands softly.
 */
export const easeOut = (u: number): number => QUARTIC(clamp(u))

/**
 * How far a motion easing in and out along a half cosine has come a share `u`
 * of the way through.
 */
export const sineInOut = (u: number): number => easeSinInOut(clamp(u))

/**
 * How far a motion easing in and out has come a share `u` of the way through,
 * along the smoothstep curve.
 */
export function smoothstep(u: number): number {
  const share = clamp(u)
  return share ** 2 * (3 - 2 * share)
}
