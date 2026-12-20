import * as svg             from '@tidemark/kit/drawing'
import { bisectRight, max } from 'd3-array'

import * as lengths from '../../common/lengths.ts'
import * as found   from '../../findings/traces.ts'
import { GAUGES }   from '../../residuals/residuals.ts'
import { phaseOf }  from './tide.ts'

/**
 * One band of NAVD 88 the passes are grouped by, its edges in centimeters,
 * its passes, the median of their gauge readings, and the median and the
 * median absolute deviation of SWOT less the gauge across them.
 */
export interface Band {
  readonly count  : number
  readonly high   : number
  readonly level  : number
  readonly low    : number
  readonly mad    : number
  readonly median : number
}

/**
 * One pass the comparison keeps at Portland, where in the tide's cycle it
 * came, from 0 at low water through 0.5 at high water, the band its gauge
 * reading falls in, and the shares of the reveal's cycle, relative to
 * the previous cycle, its dot rises in on the flood at and sinks back out at on the ebb.
 */
interface Placed {
  readonly band  : number
  readonly ebb   : number
  readonly phase : number
  readonly rise  : number
  readonly trace : found.Trace
}

/**
 * The edges of the four bands of NAVD 88 the passes are grouped by, in
 * centimeters, lowest first.
 */
const EDGES = [-200, -100, 0, 100, 250] as const
/**
 * The band the figure rests on, the meter above NAVD 88's zero.
 */
export const RESTING = 2
/**
 * When each band's passes rise in and sink back out across the reveal's
 * cycle, in seconds of it: the first band's first pass rising before the
 * cycle opens, each band after it as the water reaches it, and each sinking
 * out in the reverse order on the ebb, the passes of a band spread across
 * `spread` seconds lowest first on the flood and highest first on the ebb.
 */
const REVEAL = {
  cycle  : 18,
  ebbs   : [17.5, 15.74, 13.64, 11.74],
  rises  : [-0.44, 1.78, 4.48, 7.18],
  spread : { ebb: 1.42, rise: 1.88 }
} as const
/**
 * The passes the comparison keeps at Portland, oldest first.
 */
const KEPT = found.tracesAt(found.PORTLAND).filter(trace => !trace.screened)
/**
 * SWOT less the gauge at Portland: the median over the kept passes and its
 * median absolute deviation, in centimeters. The comparison computes
 * both before rounding the individual traces to tenths of a centimeter.
 */
export const OVERALL = GAUGES.find(gauge => gauge.station === found.PORTLAND)!

/**
 * The band a gauge reading of `level` centimeters falls in, a reading past
 * either outer edge taking the band at that edge.
 */
const bandOf = (level: number): number => bisectRight(EDGES.slice(1, -1), level)

/**
 * Sets the passes of one band on the reveal's clock, lowest first on the
 * flood and highest first on the ebb.
 */
function revealOf(band: number, among: readonly found.Trace[], reveal = REVEAL): Placed[] {
  const ordered = among.toSorted((one, other) => one.level - other.level)
  return ordered.map((trace, at) => {
    const share = at / Math.max(1, ordered.length - 1)
    return {
      band  : band,
      ebb   : (reveal.ebbs[band]! - share * reveal.spread.ebb) / reveal.cycle - 1,
      phase : phaseOf(trace),
      rise  : (reveal.rises[band]! + share * reveal.spread.rise) / reveal.cycle - 1,
      trace : trace
    }
  })
}

/**
 * The kept passes in each band, lowest band first, each set on the reveal's
 * clock.
 */
export const PLACED = EDGES.slice(1).flatMap((_, band) =>
  revealOf(band, KEPT.filter(trace => bandOf(trace.level) === band)))

/**
 * Names a band by its edges in meters, as the bar labels it.
 */
export const bandNamed = ({ high, low }: Pick<Band, 'high' | 'low'>): string =>
  `${[low, high].map(cm => lengths.figure(cm / 100, { signed: true, trimmed: true })).join(' to ')} m`

/**
 * Reads out one pass: its day, its cycle and pass, the gauge's reading and
 * SWOT's height in meters, and SWOT less the gauge in centimeters.
 */
export const readoutOf = (trace: found.Trace): readonly string[] => [
  `${found.dayOf(trace)} · C${trace.cycle} P${trace.pass}`,
  `NOAA ${lengths.meters(trace.level / 100, true)}`,
  `SWOT ${lengths.meters(trace.height / 100, true)}`,
  lengths.centimeters(trace.residual, { signed: true })
]

/**
 * Each band's edges and the passes in it, summed up.
 */
export const BANDS: readonly Band[] = EDGES.slice(1).map((high, band) => {
  const placed          = PLACED.filter(pass => pass.band === band)
  const { mad, median } = found.spreadOf(placed.map(one => one.trace.residual))
  return {
    count  : placed.length,
    high,
    level  : found.median(placed.map(one => one.trace.level)),
    low    : EDGES[band]!,
    mad,
    median
  }
})

/**
 * The centimeters a band's bar spans end to end, the farthest any band's
 * median and its deviation reach, out to the next even centimeter.
 */
const REACH = Math.ceil(max(BANDS, band => band.median + band.mad)! / 2) * 2

/**
 * How far along a band's bar `cm` centimeters stands, held a little inside
 * either end so a mark at an end stays whole.
 */
export const alongBar = (cm: number): number => svg.clamp(cm / REACH, 0.02, 0.98)
