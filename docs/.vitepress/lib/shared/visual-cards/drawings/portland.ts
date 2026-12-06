import * as svg               from '@tidemark/kit/drawing'
import { centimeters }        from '../../common/lengths.ts'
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
  const levels = traces.flatMap(trace => [trace.level, trace.height])
  const [low, high] = [Math.min(...levels), Math.max(...levels)]
  const xOf    = (time: number): number => svg.lerp(x + 20, x + w - 20, (time - first) / (last - first || 1))
  const yOf    = (value: number): number => svg.lerp(y + h - 50, y + 60, (value - low) / (high - low || 1))
  return [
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
