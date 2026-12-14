import * as svg               from '@tidemark/kit/drawing'
import { centimeters }        from '../../common/lengths.ts'
import { HOURLY_KNOWN, bandedHours } from '../../findings/hourly.ts'
import * as found             from '../../findings/traces.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * Portland, Pass by Pass as NOAA's level at each pass along the years, a ring
 * with a tie up to the height SWOT gives there, under the offset in the
 * corner.
 */
export const portland: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const traces = found.tracesAt(found.PORTLAND)
  const times  = traces.map(trace => Date.parse(trace.time))
  const [first, last] = [Math.min(...times), Math.max(...times)]
  const hours  = bandedHours(first, last, w - 39)
  const levels = [...HOURLY_KNOWN, ...traces.map(trace => trace.height)]
  const [low, high] = [Math.min(...levels), Math.max(...levels)]
  const xOf    = (time: number): number => svg.lerp(x + 20, x + w - 20, (time - first) / (last - first || 1))
  const yOf    = (value: number): number => svg.lerp(y + h - 50, y + 60, (value - low) / (high - low || 1))
  const bins   = hours.flatMap((bin, index) => bin ? [{ at: x + 20 + index, hi: yOf(bin[1]), lo: yOf(bin[0]) }] : [])
  const edge   = (key: 'hi' | 'lo') => (bin: typeof bins[number]): string => `${svg.fmt(bin.at)} ${svg.fmt(bin[key])}`
  return [
    svg.el('path', {
      'd'    : `M${bins.map(edge('hi')).join('L')}L${bins.toReversed().map(edge('lo')).join('L')}Z`,
      'fill' : pen.gauge,
      'opacity': 0.35
    }),
    ...traces.map((trace, index) => svg.el('path', {
      'd'            : svg.plumb(xOf(times[index]!), yOf(trace.level), yOf(trace.height)),
      'stroke'       : pen.solve,
      'stroke-width' : 1.5
    })),
    ...traces.map((trace, index) =>
      svg.circle([xOf(times[index]!), yOf(trace.level)], 3.2, { fill: pen.gauge })),
    caps(`Offset ${centimeters(found.offsetOf(traces), { signed: true })}`, [x, y + 30], pen.solve, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${traces.length} passes at ${found.namedOf(found.PORTLAND)}`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
