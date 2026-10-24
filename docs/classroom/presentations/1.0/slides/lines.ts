/**
 * The lines and words slide 3 draws with: a polyline whose points move in
 * place each frame, a bracket drawn on four of them, and a formula whose
 * subscripts drop.
 */
import { node }       from '../../../../.vitepress/lib/shared/svg.ts'
import type { Scene } from '../../beats/scene.ts'

/**
 * One part of a formula, its words, the class that colors them, and whether
 * it is set as a subscript.
 */
export type Part = readonly [words: string, cls: string, sub?: boolean]

/**
 * Words set upright in the body face within a formula: the operators, the
 * parentheses, and a delta.
 */
const UPRIGHT = /^[\s+−=()Δ]+$|^\) − $/u

/**
 * A bracket from `y0` down to `y1` at `x`, its arms reaching back 8, as the
 * four points of a polyline moved in place each frame.
 */
export function brace([a, b, c, d]: readonly DOMPoint[], x: number, y0: number, y1: number): void {
  if (!a || !b || !c || !d) return
  a.x = x - 8
  a.y = y0
  b.x = x
  b.y = y0
  c.x = x
  c.y = y1
  d.x = x - 8
  d.y = y1
}

/**
 * A formula whose subscripts drop a fixed share of the size and whose letters
 * after them return to one baseline, each part set with its own y.
 */
export function formula(
  sc     : Scene,
  x      : number,
  y      : number,
  parts  : readonly Part[],
  size   : number,
  cls    : string,
  parent : Element
): SVGTextElement {
  const text = sc.text(x, y, '', cls, {}, parent)
  for (const [words, role, sub] of parts) {
    const classes = [role, UPRIGHT.test(words) ? 'tk-op' : null].filter(Boolean).join(' ')
    node('tspan', {
      'class'     : classes || null,
      'font-size' : sub ? size * 0.64 : null,
      'text'      : words,
      'y'         : sub ? y + size * 0.3 : y
    }, text)
  }
  return text
}

/**
 * A polyline of `count` points, every one moved in place each frame.
 */
export function pointed(sc: Scene, count: number, cls: string, parent: Element): DOMPoint[] {
  const line = sc.el('polyline', { class: cls }, parent)
  return Array.from({ length: count }, () => line.points.appendItem(sc.svg.createSVGPoint()))
}
