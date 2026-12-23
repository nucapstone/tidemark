/**
 * Slide 9's motions: the glide its fades and draws run along, the spring its
 * words and callouts rise on, and the swell and ring of a named mark.
 */
import { clamp } from '@tidemark/kit/drawing'

import { fx, write } from './motion.ts'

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
 * The ring a mark sends out, `seconds` into its 0.9 s: it grows from 0.8 to
 * 3.2 times the mark's radius of 9, its stroke with it, and fades in and then
 * out, each half on its own quadratic.
 */
export function ripple(part: SVGElement, seconds: number): void {
  const q = clamp(seconds / 0.9)
  const size = 0.8 + 2.4 * (1 - (1 - q) ** 2)
  const lit = q < 0.5 ? 1 - (1 - 2 * q) ** 2 : (2 - 2 * q) ** 2
  write(part, 'r', fx(9 * size))
  write(part, 'opacity', (0.8 * lit).toFixed(2))
  const width = fx(2 * size)
  if (Number.parseFloat(part.style.strokeWidth) !== Number(width)) part.style.strokeWidth = width
}

/**
 * A word or card `seconds` into its rise: fading in as it settles `dy` down
 * into place on the spring, at `shown` of the opacity the rise gives it.
 */
export function lift(part: SVGElement, seconds: number, dy: number, shown = 1): void {
  const t = Math.max(seconds, 0)
  const p = 1 - Math.exp(-DECAY * t) * (Math.cos(RING * t) + (DECAY / RING) * Math.sin(RING * t))
  write(part, 'opacity', (Number(clamp(p).toFixed(2)) * shown).toFixed(2))
  write(part, 'transform', `translate(0 ${fx(dy * (1 - p))})`)
}
