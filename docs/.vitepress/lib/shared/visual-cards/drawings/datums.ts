import * as svg                   from '@tidemark/kit/drawing'
import * as found                 from '../../findings/traces.ts'
import { USUAL, cm }              from '../../heights/climb.ts'
import { TABLES }                 from '../../network/datums.ts'
import { type Drawing, rule }     from '../frame/kit.ts'

/**
 * One Pass's Climb as every gauge holding a pass from west to east, each a
 * dot at the median height its passes reach on NAVD 88 at 2010.0, the dashed
 * line the median of those heights.
 */
export const climb: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const heights = USUAL.map(one => one.navd)
  const [low, high] = [Math.min(...heights), Math.max(...heights)]
  const xOf = (index: number): number => svg.lerp(x + 20, x + w - 20, index / Math.max(1, USUAL.length - 1))
  const yOf = (value: number): number => svg.lerp(y + h - 50, y + 60, (value - low) / (high - low || 1))
  return [
    svg.el('path', {
      'd'                : svg.level(yOf(found.median(heights)), x, x + w),
      'stroke'           : pen.solve,
      'stroke-dasharray' : '8 5',
      'stroke-width'     : 2
    }),
    ...USUAL.map((one, index) => svg.circle([xOf(index), yOf(one.navd)], 4, { fill: pen.gauge })),
    caps(`Median ${cm(found.median(heights))} on NAVD 88`, [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${USUAL.length} gauges`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Two Datums in Play as every NOAA station whose table sets mean lower low
 * water against NAVD 88 from west to east, each a bar of how far that water
 * stands below NAVD 88.
 */
export const datums: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const deepest = Math.max(...TABLES.map(table => table.below))
  const pitch   = (w - 40) / TABLES.length
  const base    = y + 60
  return [
    ...TABLES.map((table, index) => {
      const length = (h - 120) * Math.max(0, table.below) / (deepest || 1)
      return svg.el('rect', {
        fill   : pen.gauge,
        height : svg.fmt(Math.max(1, length)),
        width  : svg.fmt(Math.max(1, pitch - 4)),
        x      : svg.fmt(x + 20 + pitch * index),
        y      : svg.fmt(base)
      })
    }),
    rule(base, x, x + w, pen.faint),
    caps('How far low water stands below NAVD 88', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${TABLES.length} NOAA stations`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
