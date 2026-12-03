import * as svg               from '@tidemark/kit/drawing'
import * as ridged            from '../../findings/ridges.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * Every Pass at Each Gauge as the anchors' gauges, each a ridge of its passes
 * piled by residual on a row of its own, with a tick at its bias.
 */
export const ridges: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const { axis, gauges: rows } = ridged.GROUPS[0]!
  const pitch = (h - 110) / rows.length
  const xOf   = ridged.xOn(axis, x + 20, x + w - 20)
  return [
    ...rows.flatMap((gauge, at) => {
      const base   = y + 60 + pitch * (at + 1)
      const points = ridged.ridgePoints(gauge, xOf, base, pitch * 0.9)
      return [
        svg.el('path', { 'd': ridged.areaOf(points, base), 'fill': pen.gauge, 'fill-opacity': 0.25 }),
        svg.el('path', { 'd': svg.trail(points), 'fill': 'none', 'stroke': pen.gauge, 'stroke-width': 2 }),
        svg.el('path', { d: svg.plumb(xOf(gauge.bias), base, ridged.heightAt(points, xOf(gauge.bias))), stroke: pen.ink, 'stroke-width': 2 })
      ]
    }),
    caps('Every pass at each gauge', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${rows.length} anchors, a ridge each`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
