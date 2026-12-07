import * as svg from '@tidemark/kit/drawing'

import * as tuning            from '../../tuning/transfers.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * Each transfer's best held-out score across the radii, one panel apiece
 * side by side on one score axis, as the tuning page draws them.
 */
export const transfers: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const hues = { fes: pen.trace, gomofs: pen.solve, none: pen.pass }
  const wide = (w - 40) / tuning.TRANSFERS.length
  const yOf  = (cm: number): number =>
    svg.lerp(y + h - 50, y + 60, (cm - tuning.SCORES.low) / (tuning.SCORES.high - tuning.SCORES.low))
  return [
    ...tuning.TRANSFERS.flatMap((transfer, index) => {
      const left  = x + index * (wide + 20)
      const xOf   = (radius: number): number => svg.lerp(left, left + wide, radius / (tuning.WIDEST * 1000))
      const bests = tuning.bestsOf(transfer).map(one => [xOf(one.radius_m), yOf(one.rms)] as svg.Point)
      return [
        svg.el('path', { 'd': svg.trail(bests), 'fill': 'none', 'stroke': hues[transfer], 'stroke-width': 3 }),
        ...bests.map(at => svg.circle(at, 5, { fill: hues[transfer] }))
      ]
    }),
    caps('Each transfer’s best score', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${tuning.TRANSFERS.length} transfers, every radius`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
