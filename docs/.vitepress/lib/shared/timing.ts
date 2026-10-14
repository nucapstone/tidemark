import values from '../rendered/values.json' with { type: 'json' }

import { clamp } from './svg.ts'

/**
 * The site's glide, as the four points of its cubic Bézier, which a count that
 * glides reads whole.
 */
export const CURVE     = values.glide as [number, number, number, number]
/**
 * How long each kind of motion on the site runs, in milliseconds, as
 * `Durations` in `tidemark.identity.values` declares and describes each.
 */
export const DURATIONS = values.durations
/**
 * The curve written as the timing function the sheets and the Web Animations
 * API read, which the sheets read as `--tm-glide`.
 */
export const EASED     = values.properties.glide
/**
 * How long the site waits before it acts, in milliseconds, as `Pauses` in
 * `tidemark.identity.values` declares and describes each.
 */
export const PAUSES    = values.pauses

/**
 * How far a motion easing out along the fourth power has come a share `u` of
 * the way through, so it sets off fast and lands softly.
 */
export const easeOut = (u: number): number => 1 - (1 - clamp(u)) ** 4

/**
 * How far a motion easing in and out has come a share `u` of the way through,
 * along the smoothstep curve.
 */
export const smoothstep = (u: number): number => clamp(u) ** 2 * (3 - 2 * clamp(u))
