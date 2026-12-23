/**
 * What slide 7's widgets share: the card they stand on, which holds one widget
 * a beat as a tape that scrolls up, and the pen strokes they draw with.
 */
import type { Scene } from '../../beats/scene.ts'
import { sprung } from './eased.ts'
import { alpha, fx } from './motion.ts'

/**
 * The card's box on the stage, its inner margins, the heading line each
 * widget's title stands on, and the row of the ledger's `k`th line.
 */
export const CARD = { bottom: 664, height: 448, left: 656, right: 1520, top: 216 } as const
export const HEAD = CARD.top + 48
export const LEFT = CARD.left + 40
export const RIGHT = CARD.right - 40
export const row = (k: number): number => HEAD + 52 + 64 * k

/**
 * A part `p` of the way into place from `dy` below, its opacity following `p`
 * over the whole arrival, where `rise` is opaque from halfway.
 */
export function fade(part: SVGElement, p: number, dy = 14): void {
  alpha(part, p)
  part.setAttribute('transform', `translate(0 ${fx(dy * (1 - p))})`)
}

/**
 * Scrolls the card's tape up by `laps` of the card's height.
 */
export function scrolled(tape: SVGElement, laps: number): void {
  tape.setAttribute('transform', `translate(0 ${fx(-CARD.height * laps)})`)
}

/**
 * The card at `now`, springing open from its left side since `from`.
 */
export function unfold(card: SVGElement, from: number, now: number): void {
  const opened = sprung(now, from, 0.12, 0.9)
  const wide = 0.04 + 0.96 * opened
  card.setAttribute('opacity', fx(opened))
  card.setAttribute('transform', `translate(${fx(CARD.left * (1 - wide))} 0) scale(${wide.toFixed(4)} 1)`)
}

/**
 * A pen stroke along `d` in the stroke class `cls`, its length set to one so
 * that `drawn` can draw it.
 */
export const pen = (sc: Scene, d: string, cls: string, parent: Element): SVGPathElement =>
  sc.el('path', { class: `tk-rs-pen ${cls}`, d, pathLength: 1 }, parent)
