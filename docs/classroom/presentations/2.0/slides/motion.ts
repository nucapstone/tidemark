/**
 * The motion helpers the 2.0 talk's drawn slides share: a number as a short
 * attribute value, the easings, and the two moves that bring a mark in.
 */
import { clamp, cubicOut, lerp } from '@tidemark/kit/drawing'

export const RADIANS = Math.PI / 180

/**
 * A number to one decimal, as an attribute holds it.
 */
export const fx = (value: number): string => value.toFixed(1)

/**
 * The smootherstep curve over `share`, which stands still at both ends.
 */
export const rest = (share: number): number => share * share * share * (share * (6 * share - 15) + 10)

/**
 * How far a motion `seconds` into itself has come over `length`, eased in and
 * out where `inOut` holds, else out.
 */
export const prog = (seconds: number, length: number, inOut = false): number => {
  const share = clamp(seconds / length)
  return inOut ? rest(share) : cubicOut(share)
}

/**
 * A part faded in over progress `p`.
 */
export const show = (part: SVGElement, p: number): void => part.setAttribute('opacity', fx(clamp(p)))

/**
 * A mark risen to progress `p`: fading in over the first half while it settles
 * `dy` down into place.
 */
export function rise(part: SVGElement, p: number, dy = 14): void {
  part.setAttribute('opacity', fx(clamp(p * 2)))
  part.setAttribute('transform', `translate(0 ${fx(dy * (1 - p))})`)
}

/**
 * A ring `at` seconds into a ping of `length`, widening from `r0` to `r1` as it
 * fades out, and gone before and after.
 */
export function ping(part: SVGElement, at: number, r0: number, r1: number, length = 1): void {
  const q = clamp(at / length)
  part.setAttribute('r', fx(lerp(r0, r1, cubicOut(q))))
  part.setAttribute('opacity', fx(q < 1 && at > 0 ? 0.9 * (1 - q) * clamp(q * 8) : 0))
}
