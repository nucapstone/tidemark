import * as svg               from '@tidemark/kit/drawing'
import { centimeters }        from '../../common/lengths.ts'
import * as gauges            from '../../findings/gauges.ts'
import * as spreads           from '../../findings/spreads.ts'
import * as found             from '../../findings/traces.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * One Gauge, Pass by Pass as Portland's residual at every pass along the
 * years, each a point in the hue of the way the satellite flew, under a
 * dashed line at their median, the offset.
 */
export const traced: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const traces = found.tracesAt(found.OPENS_AT)
  const { mad, median } = found.spreadOf(traces.map(trace => trace.residual))
  const times  = traces.map(trace => Date.parse(trace.time))
  const [first, last] = [Math.min(...times), Math.max(...times)]
  const reach  = Math.max(10, 5 * mad)
  const xOf    = (time: number): number => svg.lerp(x + 20, x + w - 20, (time - first) / (last - first || 1))
  const yOf    = (value: number): number =>
    svg.lerp(
      y + h - 50,
      y + 60,
      (svg.clamp(value, median - reach, median + reach) - median + reach) / (2 * reach)
    )
  return [
    svg.el('path', {
      'd'                : svg.level(yOf(median), x, x + w),
      'stroke'           : pen.solve,
      'stroke-dasharray' : '8 5',
      'stroke-width'     : 2
    }),
    ...traces.map((trace, index) =>
      svg.circle(
        [xOf(times[index]!), yOf(trace.residual)],
        3.6,
        { fill: trace.northbound ? pen.pass : pen.gauge }
      )),
    caps(`Offset ${centimeters(median, { signed: true })}`, [x, y + 30], pen.solve, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(
      `${traces.length} passes at ${found.namedOf(traces[0]!.station)}`,
      [x, y + h - 6],
      pen.quiet,
      { size: 13 }
    )
  ].join('')
}

/**
 * One Pass Across the Gauges as the pass crossing the most gauges, SWOT less
 * the gauge at each from south to north, under a dotted line at the median
 * anchor offset.
 */
export const crossing: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const traces = found.OPENS.traces
  const held   = traces.map(trace => found.clipped(trace.residual))
  const [low, high] = [
    Math.min(...held, 0, found.ANCHOR_OFFSET) - 5,
    Math.max(...held, 0, found.ANCHOR_OFFSET) + 5
  ]
  const xOf    = (index: number): number =>
    svg.lerp(x + 30, x + w - 30, traces.length === 1 ? 0.5 : index / (traces.length - 1))
  const yOf    = (value: number): number => svg.lerp(y + h - 50, y + 60, (value - low) / (high - low))
  return [
    svg.el('path', {
      'd'                : svg.level(yOf(found.ANCHOR_OFFSET), x, x + w),
      'stroke'           : pen.quiet,
      'stroke-dasharray' : '2 4',
      'stroke-width'     : 2
    }),
    ...held.map((value, index) => svg.circle([xOf(index), yOf(value)], 6, { fill: pen.pass })),
    caps(`Cycle ${found.OPENS.cycle}, pass ${found.OPENS.pass}`, [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${traces.length} gauges, south to north`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * How the Errors Spread as the Level 3 spread with distance from the ground
 * track, with the calibration applied and left out, on a log axis.
 */
export const spread: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const bins   = spreads.binsOf(spreads.PRODUCTS[0]!.key, 'cross_track')
  const values = bins
    .flatMap(bin => [bin.applied?.mad, bin.leftOut?.mad])
    .filter((value): value is number => (value ?? 0) > 0)
  const [lo, hi] = [Math.min(...values) / 1.4, Math.max(...values) * 1.4]
  const xOf    = (index: number): number =>
    svg.lerp(x + 30, x + w - 30, bins.length < 2 ? 0.5 : index / (bins.length - 1))
  const yOf    = (value: number): number =>
    svg.lerp(y + h - 50, y + 60, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))
  const line   = (corrected: boolean, hue: string): string => {
    const points = bins.flatMap((bin, index) => {
      const mad = (corrected ? bin.applied : bin.leftOut)?.mad
      return mad ? [[xOf(index), yOf(mad)] as svg.Point] : []
    })
    return svg.el('path', { 'd': svg.trail(points), 'fill': 'none', 'stroke': hue, 'stroke-width': 2.4 })
      + points.map(point => svg.circle(point, 4.4, { fill: hue })).join('')
  }
  return [
    line(false, pen.solve),
    line(true, pen.pass),
    caps('Spread by distance from the track', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${spreads.PRODUCTS[0]!.correction} applied and left out`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * From Ellipsoid to Residual as the pass the page opens on at its gauge, each
 * height it stands at on the way to NAVD 88 a step down the card, beside the
 * gauge's level, and the residual between the last of them.
 */
export const telescope: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const one    = gauges.tracedOf(found.OPENS_AT)
  const stands = found.standsOf(gauges.traceAt(one, found.OPENS.key))
  const levels = [...stands.heights, stands.level]
  const [low, high] = [Math.min(...levels), Math.max(...levels)]
  const xOf    = (index: number): number => svg.lerp(x + 20, x + w - 20, index / (levels.length - 1))
  const yOf    = (value: number): number => svg.lerp(y + h - 50, y + 60, (value - low) / (high - low || 1))
  return [
    ...levels.slice(0, -1).map((value, index) =>
      svg.el('path', {
        'd'            : `M${svg.xy([xOf(index), yOf(value)])} H${svg.fmt(xOf(index + 1))}`,
        'stroke'       : pen.pass,
        'stroke-width' : 3
      })),
    svg.circle(
      [xOf(levels.length - 1), yOf(stands.level)],
      5,
      { fill: 'none', stroke: pen.gauge, 'stroke-width': 2 }
    ),
    caps(`Residual ${centimeters(stands.residual, { signed: true })}`, [x, y + 30], pen.solve, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`Ellipsoid to gauge at ${one.name}`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * The offsets page's filter as every gauge holding a pass from west to east,
 * the gauge the page opens on ringed, over the day of the pass it opens on.
 */
export const filter: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const xOf = (index: number): number =>
    svg.lerp(x + 20, x + w - 20, index / Math.max(1, gauges.TRACED.length - 1))
  const at  = gauges.TRACED.findIndex(one => one.station === found.OPENS_AT)
  return [
    rule(y + h / 2, x, x + w, pen.faint),
    ...gauges.TRACED.map((_, index) => svg.circle([xOf(index), y + h / 2], 4, { fill: pen.gauge })),
    svg.circle([xOf(at), y + h / 2], 9, { 'fill': 'none', 'stroke': pen.solve, 'stroke-width': 2 }),
    caps(gauges.tracedOf(found.OPENS_AT).name, [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${found.dayOf(found.OPENS)}, pass ${found.OPENS.pass}`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
