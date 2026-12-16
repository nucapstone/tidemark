/**
 * Slide 9's axes: the offset across and the spread up, drawn in with their
 * captions, and widened from the first range onto the one that holds the far
 * four, the ticks of the old range leaving and those of the new coming in.
 */
import { clamp }                from '@tidemark/kit/drawing'

import type { Scene }                                  from '../../beats/scene.ts'
import { fx, rise, show }                              from './motion.ts'
import { EASE, run }                                   from './timeline.ts'
import { PLOT, type View, onPlot, signed }             from './targets-data.ts'

const XA = [-10, -5, 0, 5, 10] as const
const XB = [-250, -200, -150, -100, -50] as const
const YA = [0, 5, 10, 15] as const
const YB = [20, 40, 60, 80] as const

/**
 * A tick's numeral, quiet.
 */
const tick = (sc: Scene, words: string, anchor: string, parent: Element): SVGTextElement =>
  sc.text(0, 0, words, 'tk-label tk-tg-tick', { 'text-anchor': anchor }, parent)

/**
 * A tick placed at (`x`, `y`) at opacity `o`.
 */
function level(node: SVGElement, x: number, y: number, o: number): void {
  node.setAttribute('x', fx(x))
  node.setAttribute('y', fx(y))
  node.setAttribute('opacity', o.toFixed(2))
}

/**
 * The axes, and a painter placing them at `now` for the view `v` widened by `z`,
 * with the zero line drawn to `drawn`.
 */
export function axes(sc: Scene, parent: Element) {
  const near  = sc.g({ opacity: 0 }, parent)
  const grid  = [...YA.slice(1), ...YB].map(() => sc.el('path', { class: 'tk-tg-grid' }, parent))
  const base  = sc.el('path', { class: 'tk-tg-axis', d: `M${PLOT.left} ${PLOT.base}H${PLOT.right}`, opacity: 0 }, parent)
  const zero  = sc.el('path', { class: 'tk-tg-zero', pathLength: 1 }, parent)
  const xa    = XA.map(value => ({ node: tick(sc, value ? signed(value, 0) : '0', 'middle', near), value }))
  const xb    = XB.map(value => ({ node: tick(sc, signed(value, 0), 'middle', parent), value }))
  const ya    = YA.map(value => ({ node: tick(sc, String(value), 'end', near), value }))
  const yb    = YB.map(value => ({ node: tick(sc, String(value), 'end', parent), value }))
  const xCap  = sc.text(PLOT.left, PLOT.base + 80, 'OFFSET, LESS SWOT’S 3.0 CM', 'tk-label', {}, parent)
  const yCap  = sc.text(PLOT.left - 40, 272, 'SPREAD, CM', 'tk-label', {}, parent)
  return {
    paint(now: number, v: View, z: number, drawn: number): void {
      const zin = clamp(z * 2 - 1)
      const zout = clamp(1 - z * 3)
      show(near, run(now, 0.1, 0.6, EASE.line))
      base.setAttribute('opacity', fx(run(now, 0.1, 0.6, EASE.line)))
      rise(xCap, run(now, 0.3, 0.5), 8)
      rise(yCap, run(now, 0.34, 0.5), 8)
      zero.setAttribute('d', `M${fx(v.sx(0))} ${PLOT.base}V${PLOT.top}`)
      zero.setAttribute('stroke-dasharray', '1')
      zero.setAttribute('stroke-dashoffset', (1 - drawn).toFixed(3))
      zero.setAttribute('opacity', drawn > 0 ? '1' : '0')
      grid.forEach((line, k) => {
        const row = k < 3 ? YA[k + 1]! : YB[k - 3]!
        line.setAttribute('d', `M${PLOT.left} ${fx(v.sy(row))}H${PLOT.right}`)
        line.setAttribute('opacity', k < 3 ? '1' : zin.toFixed(2))
      })
      for (const { node, value } of xa) level(node, v.sx(value), PLOT.base + 38, zout)
      for (const { node, value } of xb) level(node, v.sx(value), PLOT.base + 38, zin * onPlot(v.sx(value) - PLOT.left))
      for (const { node, value } of ya) level(node, PLOT.left - 18, v.sy(value) + 8, value === 0 ? 1 : zout)
      for (const { node, value } of yb) level(node, PLOT.left - 18, v.sy(value) + 8, zin * onPlot(v.sy(value) - PLOT.top))
    }
  }
}
