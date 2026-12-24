/**
 * What more than one of slide 1's parts draws with: the banner's bounds, and
 * the two ways a part arrives, inked by a pen or lifted into place.
 */
import { opacityOf } from '../../stage/svg.ts'
import { since } from './opening-motion.ts'

/**
 * A part's drawing at `ms` milliseconds into the slide.
 */
export type Paint = (ms: number) => void

/**
 * The banner's left, right, and top, its foot while it stands whole, and its
 * foot once it has floated up into a strip.
 */
export const BANNER = { float: 148, foot: 300, left: 36, right: 1564, top: 36 } as const

/**
 * A path as a pen draws it, to the share of its length given. The finished
 * path carries no dashes.
 */
export function inked(path: SVGPathElement): (share: number) => void {
  path.setAttribute('pathLength', '1')
  return share => {
    path.style.strokeDasharray = share < 1 ? '1' : ''
    path.style.strokeDashoffset = share < 1 ? String(1 - share) : ''
  }
}

/**
 * Fades `part` in while lifting it `dy` into place, from `from` milliseconds.
 */
export function rise(part: SVGElement, ms: number, from: number, dy: number): void {
  const share = Math.sin((since(ms, from, 400) * Math.PI) / 2)
  part.style.opacity = opacityOf(share)
  part.setAttribute('transform', `translate(0 ${((1 - share) * dy).toFixed(1)})`)
}
