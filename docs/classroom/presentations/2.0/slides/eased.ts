/**
 * The curves slides 8 and 10 move on: a glide for a plain move, the powers a
 * fade or a fall takes, a sprung settle from rest, and stops passed through one
 * after another.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Ease } from './timeline.ts'

/**
 * One coordinate at `t` of the cubic Bezier from 0 to 1 whose two control
 * points take `a` and `b` on that axis.
 */
function coordinate(t: number, a: number, b: number): number {
  return (((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t + 3 * a) * t
}

/**
 * The cubic Bezier easing through the control points (`x1`, `y1`) and
 * (`x2`, `y2`), solved for the share of time by halving.
 */
function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  return share => {
    const x = clamp(share)
    if (x === 0 || x === 1) return x
    let [low, high] = [0, 1]
    for (let step = 0; step < 24; step++) {
      const mid = (low + high) / 2
      if (coordinate(mid, x1, x2) < x) low = mid
      else high = mid
    }
    return coordinate((low + high) / 2, y1, y2)
  }
}

export const glide = bezier(0.32, 0.72, 0, 1)
export const quadIn: Ease = u => clamp(u) ** 2
export const quadOut: Ease = u => 1 - (1 - clamp(u)) ** 2
export const quadInOut: Ease = u => (u < 0.5 ? 2 * clamp(u) ** 2 : 1 - 2 * (1 - clamp(u)) ** 2)
export const cubicIn: Ease = u => clamp(u) ** 3

/**
 * How far a spring released from rest at `from` has come at `now`. It takes
 * `length` seconds by eye, overshoots by more as `bounce` rises, and goes on
 * settling past `length`.
 */
export function sprung(now: number, from: number, bounce: number, length: number): number {
  const seconds = now - from
  if (seconds <= 0) return 0
  const rate = (2 * Math.PI) / length
  const damping = 1 - bounce
  const swing = rate * Math.sqrt(1 - damping * damping)
  const wave = Math.cos(swing * seconds) + ((damping * rate) / swing) * Math.sin(swing * seconds)
  return 1 - Math.exp(-damping * rate * seconds) * wave
}

/**
 * The value at `now` of a motion through `stops`, one equal span of `length`
 * seconds to each pair, every span eased on its own.
 */
export function through(now: number, from: number, length: number, stops: readonly number[], ease: Ease): number {
  const at = clamp((now - from) / length) * (stops.length - 1)
  const span = Math.min(Math.floor(at), stops.length - 2)
  return lerp(stops[span]!, stops[span + 1]!, ease(at - span))
}

/**
 * A part sprung up into place from `dy` below where it stands, or down from
 * above where `dy` is negative, fading in as it comes.
 */
export function lift(part: SVGElement, now: number, from: number, dy: number, bounce = 0.18, length = 0.6): void {
  const p = sprung(now, from, bounce, length)
  part.setAttribute('opacity', clamp(p).toFixed(2))
  part.setAttribute('transform', `translate(0 ${(dy * (1 - p)).toFixed(1)})`)
}
