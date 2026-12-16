/**
 * The marks slide 5's band and its shore share: the band's bounds, a
 * line of ink, and a label in the mono face.
 */
import type { Scene } from '../../beats/scene.ts'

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
