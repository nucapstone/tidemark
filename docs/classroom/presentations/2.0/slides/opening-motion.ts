/**
 * The easings slide 1's parts arrive along, each a function of the share of a
 * motion's time that has passed, and the place in a motion a moment stands at.
 */
import { CURVE, clamp } from '@tidemark/kit/drawing'

import { bezier } from '../../transition/geometry.ts'

/**
 * The site's glide: the Bézier's parameter is found by halving until its time
 * reaches `u`, and its progress is read there.
 */
export function glide(u: number): number {
  const [x1, y1, x2, y2] = CURVE
  const share = clamp(u)
  let low = 0
  let high = 1
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2
    if (bezier(middle, 0, x1, x2, 1) < share) low = middle
    else high = middle
  }
  return bezier(low, 0, y1, y2, 1)
}

/**
 * An ease in and out along the power `exponent`.
 */
export const inOut = (u: number, exponent = 2): number => {
  const share = clamp(u)
  return share < 0.5 ? (2 * share) ** exponent / 2 : 1 - (2 - 2 * share) ** exponent / 2
}

/**
 * A spring at rest released toward one, `bounce` of it left undamped, its
 * swing `period` milliseconds long, read `elapsed` milliseconds after release.
 */
export function spring(elapsed: number, bounce: number, period: number): number {
  if (elapsed <= 0) return 0
  const damping = 1 - bounce
  const angular = (2 * Math.PI) / period
  const damped = angular * Math.sqrt(1 - damping ** 2)
  return (
    1 -
    Math.exp(-damping * angular * elapsed) *
      (Math.cos(damped * elapsed) + ((damping * angular) / damped) * Math.sin(damped * elapsed))
  )
}

/**
 * The share of the `length` milliseconds from `from` that has passed at `ms`.
 */
export const since = (ms: number, from: number, length: number): number => clamp((ms - from) / length)
