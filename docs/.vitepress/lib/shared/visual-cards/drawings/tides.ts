import * as svg               from '@tidemark/kit/drawing'
import * as tides             from '../../findings/tides.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * Places `value` on a log axis from `lo` to `hi` across `from` to `to`.
 */
const logged = (lo: number, hi: number, from: number, to: number) => (value: number): number =>
  svg.lerp(from, to, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))

/**
 * Short Records as each constituent's departure in wave height from NOAA's
 * against the record's length, one line in its series hue for each, on a log
 * axis.
 */
export const tideShort: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const values = tides.SHORT.map(row => row.amplitude)
  const days   = tides.LENGTHS.map(length => length.days)
  const xOf    = (day: number): number => svg.lerp(x + 20, x + w - 20, day / Math.max(...days))
  const yOf    = logged(Math.min(...values), Math.max(...values), y + h - 50, y + 60)
  return [
    ...tides.CONSTITUENTS.map((name, at) => svg.el('path', {
      'd'            : svg.trail(tides.LENGTHS.map(length => [xOf(length.days), yOf(length.values[name]!.amplitude)])),
      'fill'         : 'none',
      'stroke'       : pen.series[at % pen.series.length]!,
      'stroke-width' : 3
    })),
    caps('How far a short record’s fit sits', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${tides.LENGTHS.length} record lengths`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Reading Across a Gap as the miss through the tide and along the straight
 * line against the gap's length, both axes logarithmic.
 */
export const tideGaps: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const misses = tides.GAPS.flatMap(gap => [gap.tide, gap.line])
  const hours  = tides.GAPS.map(gap => gap.hours)
  const xOf    = logged(Math.min(...hours), Math.max(...hours), x + 20, x + w - 20)
  const yOf    = logged(Math.min(...misses), Math.max(...misses), y + h - 50, y + 60)
  return [
    svg.el('path', { 'd': svg.trail(tides.GAPS.map(gap => [xOf(gap.hours), yOf(gap.line)])), 'fill': 'none', 'stroke': pen.sand, 'stroke-dasharray': '8 5', 'stroke-width': 3 }),
    svg.el('path', { 'd': svg.trail(tides.GAPS.map(gap => [xOf(gap.hours), yOf(gap.tide)])), 'fill': 'none', 'stroke': pen.trace, 'stroke-width': 3 }),
    caps('Miss across a hidden gap', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${tides.GAPS.length} gap lengths`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Against NOAA's Constants as the fit less NOAA in wave height at each
 * station, a row for each with a dot in each constituent's series hue about
 * a dashed line at zero.
 */
export const tideCheck: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const reach = Math.max(...tides.CHECKED.map(row => Math.abs(row.amplitude)))
  const xOf   = (value: number): number => svg.lerp(x + 20, x + w - 20, (value + reach) / (2 * reach))
  const pitch = (h - 110) / tides.STATIONS.length
  return [
    svg.el('path', { 'd': svg.plumb(xOf(0), y + 50, y + h - 40), 'stroke': pen.quiet, 'stroke-dasharray': '8 5', 'stroke-width': 2 }),
    ...tides.STATIONS.flatMap((station, at) => {
      const middle = y + 60 + pitch * (at + 0.5)
      return tides.CHECKED.filter(row => row.label === station).map(row =>
        svg.circle([xOf(row.amplitude), middle], 6, { fill: pen.series[tides.CONSTITUENTS.indexOf(row.constituent) % pen.series.length]! }))
    }),
    caps('Fit less NOAA at each station', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${tides.STATIONS.length} NOAA stations`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
