/**
 * Slide 9's two easings: the glide its fades and draws run along, and the
 * spring its words and callouts rise on.
 */
import { clamp } from '@tidemark/kit/drawing'

import { fx } from './motion.ts'

/**
 * The share of its own speed the rising spring is damped by, a bounce of 0.18
 * short of standing still.
 */
const DAMP = 1 - 0.18
/**
 * The rising spring's angular frequency, over a perceived 0.6 s.
 */
const STIFF = (2 * Math.PI) / 0.6
/**
 * The rate the spring's swing dies away at, a second.
 */
const DECAY = DAMP * STIFF
/**
 * The damped spring's own angular frequency.
 */
const RING = STIFF * Math.sqrt(1 - DAMP * DAMP)

/**
 * One coordinate at `t` of a cubic Bézier from 0 to 1 whose two handles stand
 * at `a` and `b`.
 */
const curve = (a: number, b: number, t: number): number => 3 * t * (1 - t) * (a * (1 - t) + b * t) + t ** 3

/**
 * The share of its way a motion has come at `share` of its length, along the
 * Bézier (0.32, 0.72, 0, 1), its parameter found by halving.
 */
export function glide(share: number): number {
  const u = clamp(share)
  let low = 0
  let high = 1
  for (let step = 0; step < 24; step++) {
    const mid = (low + high) / 2
    if (curve(0.32, 0, mid) < u) low = mid
    else high = mid
  }
  return curve(0.72, 1, low)
}

/**
 * How far out a swell stands at `share` of its length: none at both ends and
 * whole halfway, each half easing in and out on its own quadratic.
 */
export function swell(share: number): number {
  const out = 1 - Math.abs(2 * clamp(share) - 1)
  return out < 0.5 ? 2 * out ** 2 : 1 - 2 * (1 - out) ** 2
}

/**
 * A word or card `seconds` into its rise: fading in as it settles `dy` down
 * into place on the spring.
 */
export function lift(part: SVGElement, seconds: number, dy: number): void {
  const t = Math.max(seconds, 0)
  const p = 1 - Math.exp(-DECAY * t) * (Math.cos(RING * t) + (DECAY / RING) * Math.sin(RING * t))
  part.setAttribute('opacity', clamp(p).toFixed(2))
  part.setAttribute('transform', `translate(0 ${fx(dy * (1 - p))})`)
}
