/**
 * The motion helpers the 2.0 talk's drawn slides share: a number as a short
 * attribute value, the easings, and the two moves that bring a mark in.
 */
import { clamp, cubicOut, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'

export const RADIANS = Math.PI / 180

/**
 * How far a carried part's entrance has come: `p`, or all of it once a
 * transition has set the part down on `scene`.
 */
export const carried = (p: number, scene: Scene): number => (scene.landed ? 1 : p)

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
 * The value `p` of the way along `stops`, which are spread evenly over the
 * motion and joined by straight lines.
 */
export function keyed(stops: readonly number[], p: number): number {
  const at = clamp(p) * (stops.length - 1)
  const from = Math.min(Math.floor(at), stops.length - 2)
  return lerp(stops[from]!, stops[from + 1]!, at - from)
}

/**
 * A part faded in over progress `p`.
 */
export const show = (part: SVGElement, p: number): void => write(part, 'opacity', fx(clamp(p)))

/**
 * A mark risen to progress `p`: fading in over the first half while it settles
 * `dy` down into place.
 */
export function rise(part: SVGElement, p: number, dy = 14): void {
  write(part, 'opacity', fx(clamp(p * 2)))
  write(part, 'transform', `translate(0 ${fx(dy * (1 - p))})`)
}

/**
 * A ring `at` seconds into a ping of `length`, widening from `r0` to `r1` as it
 * fades out, and gone before and after.
 */
export function ping(part: SVGElement, at: number, r0: number, r1: number, length = 1): void {
  const q = clamp(at / length)
  write(part, 'r', fx(lerp(r0, r1, cubicOut(q))))
  write(part, 'opacity', fx(q < 1 && at > 0 ? 0.9 * (1 - q) * clamp(q * 8) : 0))
}

/**
 * A stroke drawn along its length to progress `p`, for a part whose
 * `pathLength` is one, at `opacity`, which shows it once any of it is drawn.
 */
export function drawn(part: SVGElement, p: number, opacity = p > 0 ? '1' : '0'): void {
  write(part, 'stroke-dasharray', '1')
  write(part, 'stroke-dashoffset', (1 - clamp(p)).toFixed(3))
  write(part, 'opacity', opacity)
}

/**
 * A part scaled `sx` across and `sy` down about the point (`ox`, `oy`), shown
 * once either is above zero.
 */
export function scaled(part: SVGElement, sx: number, sy: number, ox: number, oy: number): void {
  write(
    part,
    'transform',
    `translate(${fx(ox)} ${fx(oy)}) scale(${Math.max(sx, 1e-3).toFixed(3)} ${Math.max(sy, 1e-3).toFixed(3)}) translate(${fx(-ox)} ${fx(-oy)})`
  )
  write(part, 'opacity', sx > 0 && sy > 0 ? '1' : '0')
}

/**
 * A part popped in about (`ox`, `oy`) at progress `p`, growing from `from` of
 * its size as it fades in.
 */
export function popped(part: SVGElement, p: number, from: number, ox: number, oy: number): void {
  const k = from + (1 - from) * p
  write(part, 'transform', `translate(${fx(ox)} ${fx(oy)}) scale(${k.toFixed(3)}) translate(${fx(-ox)} ${fx(-oy)})`)
  write(part, 'opacity', clamp(p * 3).toFixed(2))
}

/**
 * A part's opacity set to `value` between none and all, to two places.
 */
export const alpha = (part: SVGElement, value: number): void => write(part, 'opacity', clamp(value).toFixed(2))

/**
 * A part moved to (`x`, `y`) and scaled `sx` across and `sy` down, about the
 * origin its box sets.
 */
export function place(part: SVGElement, x: number, y: number, sx = 1, sy = sx): void {
  write(part, 'transform', `translate(${fx(x)} ${fx(y)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`)
}

/**
 * Sets the attribute `name` of `part` to `value` where it holds another, since
 * a browser restyles the part on every write, changed or not.
 */
export function write(part: Element, name: string, value: string): void {
  if (part.getAttribute(name) !== value) part.setAttribute(name, value)
}
