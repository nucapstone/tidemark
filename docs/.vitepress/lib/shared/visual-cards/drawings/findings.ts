import * as svg               from '@tidemark/kit/drawing'
import { centimeters }        from '../../common/lengths.ts'
import * as comparison        from '../../comparison/gauges.ts'
import * as coverage          from '../../findings/coverage.ts'
import * as gauges            from '../../findings/gauges.ts'
import * as jumped            from '../../findings/jumps.ts'
import * as spreads           from '../../findings/spreads.ts'
import * as found             from '../../findings/traces.ts'
import * as neighbors         from '../../neighbors/neighbors.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * One Gauge, Pass by Pass as Portland's residual at every pass along the
 * years, each a point in the hue of the way the satellite flew, under a
 * dashed line at the median of the passes the screen keeps, the offset.
 */
export const traced: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const traces = found.tracesAt(found.OPENS_AT)
  const { mad, median } = found.spreadOf(found.keptOf(traces))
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
 * Two Readings of One Surface as every gauge's median residual a column from
 * zero, lowest to highest, in the hue of its step, over the band of the goal,
 * a column past the reach held at its edge.
 */
export const compared: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const hue   = { far: pen.warm, near: pen.sand, within: pen.cold } as const
  const pitch = (w - 40) / comparison.LOW_TO_HIGH.length
  const yOf   = (value: number): number =>
    svg.lerp(y + h - 50, y + 60, (svg.clamp(value, -comparison.REACH, comparison.REACH) + comparison.REACH) / (2 * comparison.REACH))
  const zero  = yOf(0)
  return [
    svg.el('rect', { 'fill': pen.cold, 'fill-opacity': 0.2, 'height': svg.fixed(yOf(-comparison.GOAL) - yOf(comparison.GOAL), 2), 'width': w - 40, 'x': x + 20, 'y': svg.fixed(yOf(comparison.GOAL), 2) }),
    ...comparison.LOW_TO_HIGH.map((one, at) => {
      const tip = yOf(one.median)
      return svg.el('rect', {
        fill   : hue[comparison.stepOf(one.median)],
        height : svg.fixed(Math.max(1.5, Math.abs(tip - zero)), 2),
        width  : svg.fixed(pitch * 0.62, 2),
        x      : svg.fixed(x + 20 + pitch * (at + 0.19), 2),
        y      : svg.fixed(Math.min(tip, zero), 2)
      })
    }),
    caps(`±${comparison.GOAL} cm goal`, [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${comparison.GAUGES.length} gauges, lowest to highest`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Two Causes as each gauge publishing its level high a bar of its height above
 * its neighbor in the gauge's series hue, the gauge's level above SWOT a
 * diamond on it.
 */
export const causes: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const sides = neighbors.SIDES.filter(side => side.station !== neighbors.HOURLY)
  const reach = Math.max(...sides.map(side => side.gap))
  const xOf   = (value: number): number => svg.lerp(x + 20, x + w - 20, value / reach)
  const pitch = (h - 110) / sides.length
  return [
    ...sides.flatMap((side, at) => {
      const middle = y + 60 + pitch * (at + 0.5)
      const above  = xOf(-(side.median ?? 0))
      return [
        svg.el('rect', { fill: pen.series[neighbors.STATIONS.indexOf(side.station)]!, height: svg.fixed(pitch * 0.4, 2), rx: 3, width: svg.fixed(xOf(side.gap) - xOf(0), 2), x: x + 20, y: svg.fixed(middle - pitch * 0.2, 2) }),
        svg.el('path', { d: `M${svg.xy([above, middle - 9])} L${svg.xy([above + 8, middle])} L${svg.xy([above, middle + 9])} L${svg.xy([above - 8, middle])} Z`, fill: pen.pass })
      ]
    }),
    caps('Level published high', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${sides.length} sides above the neighbor`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Brook Against Harbor as the brook's level each hour a point against the
 * harbor's, far above the diagonal the two would share were they one water.
 */
export const brook: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const hours = neighbors.HOURS[neighbors.HOURLY]!
  const { across, up } = neighbors.AXES
  const xOf   = (value: number): number => svg.lerp(x + 20, x + w - 20, (value - across[0]) / (across[1] - across[0]))
  const yOf   = (value: number): number => svg.lerp(y + h - 50, y + 60, (value - up[0]) / (up[1] - up[0]))
  return [
    svg.el('path', { 'd': `M${svg.xy([xOf(across[0]), yOf(across[0])])} L${svg.xy([xOf(across[1]), yOf(across[1])])}`, 'stroke': pen.mid, 'stroke-dasharray': '8 5', 'stroke-width': 2 }),
    ...hours.filter((_, at) => at % 4 === 0).map(hour =>
      svg.circle([xOf(hour.neighbor), yOf(hour.level)], 2.4, { 'fill': pen.series[neighbors.STATIONS.indexOf(neighbors.HOURLY)]!, 'fill-opacity': 0.6 })),
    caps('Level against the harbor', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${hours.length} hours at the brook`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * The Jump at Each Change as each change's jump across every gauge in the
 * first product a point on the line of its interval, the calibration or the
 * crossover correction applied, about a dashed line at zero.
 */
export const jumps: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const product = jumped.PRODUCTS[0]!.key
  const rows    = jumped.JUMPS.filter(jump => jump.corrected && jump.station === null && spreads.productOf(jump) === product)
  const reach   = jumped.reachOf(rows)
  const xOf     = (value: number): number => svg.lerp(x + 20, x + w - 20, (value + reach) / (2 * reach))
  const pitch   = (h - 110) / Math.max(1, rows.length)
  return [
    svg.el('path', { 'd': svg.plumb(xOf(0), y + 50, y + h - 40), 'stroke': pen.quiet, 'stroke-dasharray': '8 5', 'stroke-width': 2 }),
    ...rows.flatMap((jump, at) => {
      const middle = y + 60 + pitch * (at + 0.5)
      return [
        svg.el('path', { 'd': svg.level(middle, xOf(jump.low), xOf(jump.high)), 'stroke': pen.pass, 'stroke-width': 3 }),
        svg.circle([xOf(jump.jump), middle], 6, { fill: pen.pass })
      ]
    }),
    caps('The jump at each change', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${rows.length} ${rows.length === 1 ? 'switch' : 'switches'}, every gauge`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Where Each Gauge Sits Across Each Pass as a lane for every pass, each place
 * it reaches a dot at its distance off the track about the dashed nadir, in
 * the gauge's hue under the swath and the sand's in the gap beneath it.
 */
export const lanes: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const reach = coverage.SEARCHED.widest / 1000
  const pitch = (h - 100) / coverage.NUMBERS.length
  const xOf   = (km: number): number => svg.lerp(x + 20, x + w - 20, (svg.clamp(km, -reach, reach) + reach) / (2 * reach))
  return [
    svg.el('path', { 'd': svg.plumb(xOf(0), y + 46, y + h - 40), 'stroke': pen.quiet, 'stroke-dasharray': '8 5', 'stroke-width': 2 }),
    ...coverage.NUMBERS.flatMap((number, at) => {
      const middle = y + 50 + pitch * (at + 0.5)
      return [
        svg.el('path', { d: svg.level(middle + pitch / 2, x + 20, x + w - 20), stroke: pen.faint, 'stroke-width': 1 }),
        ...coverage.LANES.flatMap(lane => lane.cells.filter(cell => cell.number === number && cell.paired > 0))
          .map(cell => svg.circle([xOf(cell.km), middle], 5, { fill: cell.zone === 'gap' ? pen.sand : pen.gauge }))
      ]
    }),
    caps('Where each gauge sits across each pass', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${coverage.NUMBERS.length} passes, ${coverage.LANES.length} places`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Passes Paired Each Cycle as a calendar, a row for each year and a cell for
 * each cycle in it, washed darker the more passes the cycle pairs, with a
 * band of Apricot along the top of each cell holding a look gone missing.
 */
export const cycles: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const years = [...new Set(coverage.CYCLES.map(one => new Date(one.start).getUTCFullYear()))]
  const most  = Math.max(...coverage.CYCLES.map(one => one.paired))
  const span  = coverage.REPEAT
  const [cw, ch] = [(w - 40) / 18, (h - 110) / years.length]
  return [
    ...coverage.CYCLES.flatMap(one => {
      const year   = new Date(one.start).getUTCFullYear()
      const [cx, cy] = [x + 40 + Math.floor((one.start - Date.UTC(year, 0, 1)) / span) * cw, y + 50 + years.indexOf(year) * ch]
      return [
        svg.el('rect', { 'fill': pen.cold, 'fill-opacity': svg.fixed(0.12 + 0.68 * one.paired / most, 3), 'height': svg.fmt(ch - 4), 'width': svg.fmt(cw - 4), 'x': svg.fmt(cx), 'y': svg.fmt(cy) }),
        ...one.missing > 0 ? [svg.el('rect', { fill: pen.warm, height: 6, width: svg.fmt(cw - 4), x: svg.fmt(cx), y: svg.fmt(cy) })] : []
      ]
    }),
    caps('Passes paired each cycle', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${coverage.CYCLES.length} cycles, ${years.length} years`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
