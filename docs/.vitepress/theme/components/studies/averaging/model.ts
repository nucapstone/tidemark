import { clamp }                   from '@tidemark/kit/drawing'
import { randomLcg, randomNormal } from 'd3-random'

/**
 * The most passes the widget counts, and the counts the rail marks along the
 * way, each twice the last.
 */
export const MOST   = 64
export const MARKED = [1, 2, 4, 8, 16, 32, 64] as const

/**
 * The scatter of one pass about its aim, in the drawing's pixels and
 * illustrative only.
 */
export const SCATTER = 36

/**
 * The share of one pass's scatter left in the average of `count` passes, which
 * falls with the square root of the count wherever the scatter from one pass
 * to the next is independent.
 */
export const leftOf = (count: number): number => 1 / Math.sqrt(count)

/**
 * `count` draws from one standard normal, the same on every visit and for
 * every reader, so the made-up passes never change under them.
 */
export function drawn(count: number, seed: number): number[] {
  const next = randomNormal.source(randomLcg(seed))(0, 1)
  return Array.from({ length: count }, () => next())
}

/**
 * The scene the drawing stands on, one gauge's pier in the water with the
 * satellite's passes over it, in the drawing's pixels and illustrative only.
 */
export interface Scene {
  height : number
  left   : number
  level  : number
  right  : number
  width  : number
}

/**
 * Where a pass's estimate stands, kept inside the scene so a far draw still
 * shows.
 */
export const placed = ({ height }: Scene, aim: number, draw: number): number =>
  clamp(aim + SCATTER * draw, 14, height - 10)
