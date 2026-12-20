/**
 * Slide 5's band and shore share bounds, lines, and labels. The band
 * also uses arrows to mark distances and water levels.
 */
import type { Scene } from '../../beats/scene.ts'
import { fx } from './motion.ts'

/**
 * The band's left and right, the water's rest line, its floor, and the datum.
 */
export const BAND = { datum: 778, floor: 812, left: 110, level: 716, right: 1150 } as const

/**
 * A line of ink: a path in the band's line.
 */
export const line = (sc: Scene, d: string, parent: Element, cls = ''): SVGPathElement =>
  sc.el('path', { class: `tk-fb-line ${cls}`, d }, parent)

/**
 * A label in the mono face's capitals.
 */
export const label = (sc: Scene, x: number, y: number, words: string, cls: string, parent: Element): SVGTextElement =>
  sc.text(x, y, words, `tk-fb-label ${cls}`, {}, parent)

/**
 * A dimension's head length and half width, and the tick across each end.
 */
const HEAD = { length: 16, tick: 10, width: 5.5 } as const

/**
 * A slim filled head at (`x`, `y`) pointing along (`dx`, `dy`).
 */
function head(x: number, y: number, dx: number, dy: number): string {
  const { length, width } = HEAD
  return (
    `M${fx(x)} ${fx(y)}L${fx(x - dx * length - dy * width)} ${fx(y - dy * length + dx * width)}` +
    `Q${fx(x - dx * length * 0.78)} ${fx(y - dy * length * 0.78)} ${fx(x - dx * length + dy * width)} ${fx(y - dy * length - dx * width)}Z`
  )
}

/**
 * A dimension as slide 3 draws one: a shaft stopping short of two slim filled
 * heads, a witness tick across each end. `vertical` and `horizontal` set it.
 */
export function dimension(sc: Scene, parent: Element, cls: string) {
  const group = sc.g({ opacity: 0 }, parent)
  const shaft = sc.el('path', { class: `tk-fb-dim ${cls}` }, group)
  const heads = sc.el('path', { class: `tk-fb-head ${cls}` }, group)
  return {
    group,
    horizontal(x0: number, x1: number, y: number): void {
      const { length, tick } = HEAD
      shaft.setAttribute(
        'd',
        `M${x0} ${y - tick}V${y + tick}M${x1} ${y - tick}V${y + tick}M${fx(x0 + length * 0.7)} ${y}H${fx(x1 - length * 0.7)}`
      )
      heads.setAttribute('d', head(x0, y, -1, 0) + head(x1, y, 1, 0))
    },
    vertical(x: number, y0: number, y1: number): void {
      const { length, tick } = HEAD
      const sign = Math.sign(y1 - y0) || 1
      shaft.setAttribute(
        'd',
        `M${x} ${fx(y0 + sign * length * 0.7)}V${fx(y1 - sign * length * 0.7)}M${x - tick} ${fx(y0)}H${x + tick}M${x - tick} ${fx(y1)}H${x + tick}`
      )
      heads.setAttribute('d', head(x, y0, 0, -sign) + head(x, y1, 0, sign))
    }
  }
}
