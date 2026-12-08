import * as svg                  from '@tidemark/kit/drawing'
import { leastIndex, mean, min } from 'd3-array'

import levelled from '../../rendered/levels.json' with { type: 'json' }
import shipped  from '../../rendered/traces.json' with { type: 'json' }

import { centimeters }       from '../common/lengths.ts'
import { LEVELS }            from '../command/sentences.ts'
import { STATIONS }          from '../gauges/map/stations.ts'
import { deviation, median } from '../heights/statistics.ts'
import { GAUGES }            from '../residuals/residuals.ts'

export { centimeters, median }

/**
 * The direction the satellite flew over a gauge, which colors each pass in the
 * findings figures.
 */
export type Heading = 'north' | 'south'

/**
 * Every pass the satellite made over one or more gauges, under the cycle and
 * the pass that name it, the direction it flew, and its traces at each gauge
 * it crossed from south to north.
 */
export interface Crossing {
  readonly cycle   : number
  readonly heading : Heading
  readonly key     : string
  readonly pass    : number
  readonly time    : string
  readonly traces  : readonly Trace[]
}

/**
 * A middle and a spread of a run of values, the median and the median absolute
 * deviation about it.
 */
export interface Spread {
  readonly mad    : number
  readonly median : number
}

/**
 * Where a pass's height stands after each step it takes to NAVD 88, in
 * centimeters to a tenth: above the ellipsoid, in the NAD83(2011) frame, with
 * the geoid height taken out, at the median of the pass's samples on NAVD 88,
 * and moved to epoch 2010.0 by the land's motion, which is SWOT's height. The
 * gauge's level and the residual stand on the same tenths, so SWOT's height
 * less the level is the residual exactly.
 */
export interface Stands {
  readonly heights  : readonly [ellipsoid: number, frame: number, geoid: number, navd: number, swot: number]
  readonly level    : number
  readonly residual : number
}

/**
 * One pass at one gauge as `tidemark compare` traces it, every step its height
 * took to NAVD 88 in centimeters, the median over the pass's kept samples of
 * what that step adds, beside the gauge's level, the residual, the height's
 * own uncertainty, the instant to the minute in UTC, the cycle, the pass, the
 * product it came from, the direction the satellite flew, and whether the
 * comparison's screen sets the pass aside at the gauge.
 */
export interface Trace {
  readonly cycle       : number
  readonly ellipsoid   : number
  readonly frame       : number
  readonly geoid       : number
  readonly height      : number
  readonly land        : number
  readonly level       : number
  readonly navd        : number
  readonly northbound  : boolean
  readonly pass        : number
  readonly product     : string
  readonly residual    : number
  readonly screened    : boolean
  readonly station     : string
  readonly time        : string
  readonly uncertainty : number
}

/**
 * Each gauge's latitude, which orders the gauges a pass crossed from south
 * to north.
 */
const LATITUDES: ReadonlyMap<string, number> =
  new Map(STATIONS.map(station => [station.station, station.latitude]))
/**
 * How far from zero, in centimeters, a pass's residual at a gauge reaches on
 * the crossing's card before the card holds it there.
 */
const LIMIT = 100
/**
 * A residual held inside `LIMIT` either side of zero, as the crossing's card
 * draws it.
 */
export const clipped = (residual: number): number => svg.clamp(residual, -LIMIT, LIMIT)
/**
 * Every pass at every gauge, ordered by gauge and then by instant, read from
 * the columns `Comparison.traced` writes.
 */
export const TRACES: readonly Trace[] = shipped.passes.station.map((station, index) => ({
  cycle       : shipped.passes.cycle_number[index]!,
  ellipsoid   : shipped.passes.height_ellipsoid[index]!,
  frame       : shipped.passes.frame_shift[index]!,
  geoid       : shipped.passes.geoid_height[index]!,
  height      : shipped.passes.height_navd88_2010[index]!,
  land        : shipped.passes.land_shift[index]!,
  level       : shipped.passes.level_navd88[index]!,
  navd        : shipped.passes.height_navd88[index]!,
  northbound  : shipped.passes.northbound[index]!,
  pass        : shipped.passes.pass_number[index]!,
  product     : shipped.passes.product[index]!,
  residual    : shipped.passes.residual[index]!,
  screened    : shipped.passes.screened[index]!,
  station,
  time        : shipped.passes.time[index]!,
  uncertainty : shipped.passes.uncertainty[index]!
}))

/**
 * The median of `values` and the median absolute deviation about it.
 */
export function spreadOf(values: readonly number[]): Spread {
  return { mad: deviation(values), median: median(values) }
}

/**
 * The median anchor offset, the median over every anchor whose NAVD 88 offset
 * the comparison trusts of that anchor's median residual, in centimeters.
 */
export const ANCHOR_OFFSET =
  median(GAUGES.filter(gauge => gauge.anchor && !gauge.uncertain).map(gauge => gauge.median))

/**
 * The Pearson correlation of `xs` with `ys`, and `NaN` where either holds no
 * spread.
 */
export function correlationOf(xs: readonly number[], ys: readonly number[]): number {
  const [mx, my] = [mean(xs)!, mean(ys)!]
  const [sxy, sxx, syy] = xs.reduce(([xy, xx, yy], x, index) => {
    const [dx, dy] = [x - mx, ys[index]! - my]
    return [xy + dx * dy, xx + dx * dx, yy + dy * dy]
  }, [0, 0, 0])
  return sxy / Math.sqrt(sxx * syy)
}

/**
 * Every pass the satellite made over a gauge, ordered by instant, each with
 * its traces from south to north.
 */
export const CROSSINGS: readonly Crossing[] = [...Map.groupBy(TRACES, keyOf)]
  .map(([key, traces]) => ({
    cycle   : traces[0]!.cycle,
    heading : headingOf(traces[0]!),
    key,
    pass   : traces[0]!.pass,
    time   : min(traces, trace => trace.time)!,
    traces : traces.toSorted((a, b) => (LATITUDES.get(a.station) ?? 0) - (LATITUDES.get(b.station) ?? 0))
  }))
  .toSorted((a, b) => a.time.localeCompare(b.time))

/**
 * The crossing the figure opens on, the one crossing the most gauges, the
 * latest of those where several cross as many.
 */
export const OPENS =
  CROSSINGS.reduce((best, crossing) => crossing.traces.length >= best.traces.length ? crossing : best)

/**
 * The residuals of the passes among `traces` the screen keeps, which every
 * median and spread the findings figures compute reads.
 */
export const keptOf = (traces: readonly Pick<Trace, 'residual' | 'screened'>[]): number[] =>
  traces.filter(trace => !trace.screened).map(trace => trace.residual)

/**
 * The offset of `traces`, the median of the residuals of the passes the
 * screen keeps.
 */
export const offsetOf = (traces: readonly Pick<Trace, 'residual' | 'screened'>[]): number =>
  median(keptOf(traces))

/**
 * The index of the pass among `traces` whose residual sits nearest the
 * median of the passes the screen keeps, the offset.
 */
export function middleOf(traces: readonly Pick<Trace, 'residual' | 'screened'>[]): number {
  const offset = offsetOf(traces)
  // `@types/d3-array` types the index as possibly undefined, which `leastIndex` never returns.
  return leastIndex(traces, trace => Math.abs(trace.residual - offset))!
}

/**
 * The direction the satellite flew over the gauge on `trace`.
 */
export function headingOf(trace: Pick<Trace, 'northbound'>): Heading {
  return trace.northbound ? 'north' : 'south'
}

/**
 * The name a figure sets for the gauge `station`, the label `tidemark compare`
 * ships for it, or the station itself where the residuals hold no such gauge.
 */
export const namedOf = (station: string): string =>
  GAUGES.find(each => each.station === station)?.label ?? station

/**
 * The key a pass at a gauge is picked by, its cycle and its pass.
 */
export function keyOf(trace: Pick<Trace, 'cycle' | 'pass'>): string {
  return `${trace.cycle}/${trace.pass}`
}

/**
 * Writes the day `one` fell on, as its time's first ten characters.
 */
export const dayOf = ({ time }: Pick<Trace, 'time'>): string => time.slice(0, 10)

/**
 * The words naming a pass, its day, its cycle and pass, and the way the
 * satellite flew.
 */
const namedPass = (
  { cycle, heading, pass, time }: Pick<Crossing, 'cycle' | 'heading' | 'pass' | 'time'>
): string =>
  `${dayOf({ time })}, cycle ${cycle}, pass ${pass}, ${heading}bound`

/**
 * The words naming a pass at a gauge, its day, its cycle and pass, and the way
 * the satellite flew.
 */
export const passNamed = (trace: Trace): string => namedPass({ ...trace, heading: headingOf(trace) })

/**
 * The words the product a trace came from reads under.
 */
export const productOf = (trace: Pick<Trace, 'product'>): string =>
  LEVELS[trace.product]?.name ?? trace.product

/**
 * Rounds `trace`'s steps to tenths of a centimeter and stands each height on
 * the tenths of the steps before it.
 */
export function standsOf(trace: Trace): Stands {
  const [ellipsoid, frame, geoid, navd, swot, residual] = [
    trace.ellipsoid, trace.frame, -trace.geoid, trace.navd, trace.height, trace.residual
  ].map(value => Math.round(value * 10)) as [number, number, number, number, number, number]
  return {
    heights  : [ellipsoid, ellipsoid + frame, ellipsoid + frame + geoid, navd, swot]
      .map(tenths => tenths / 10) as [number, number, number, number, number],
    level    : (swot - residual) / 10,
    residual : residual / 10
  }
}

/**
 * Every gauge holding a trace, ordered by name.
 */
const STATIONS_TRACED: readonly string[] = [...new Set(TRACES.map(trace => trace.station))]
  .toSorted((a, b) => namedOf(a).localeCompare(namedOf(b)))

/**
 * The NOAA station at Portland, which NOAA keeps on NAVD 88 itself.
 */
export const PORTLAND = 'NWLON_8418150'

/**
 * NOAA's hourly level at Portland in centimeters on NAVD 88, from the
 * instant of the hour `first` names, one level for each hour after it.
 */
export const HOURLY: { readonly first: number, readonly levels: readonly (number | null)[] } = {
  first  : Date.parse(`${levelled.first}:00Z`),
  levels : levelled.levels
}

/**
 * The hourly levels that hold a reading.
 */
export const HOURLY_KNOWN: readonly number[] = HOURLY.levels.filter(level => level !== null)

/**
 * The lowest and the highest of NOAA's hourly levels in each of `count` equal
 * spans from the instant `from` to `to`, or `undefined` for a span holding no
 * hour, which a figure draws as a band where the hours outrun its pixels.
 */
export function bandedHours(from: number, to: number, count: number): readonly (readonly [lo: number, hi: number] | undefined)[] {
  const bands: ([lo: number, hi: number] | undefined)[] = Array.from({ length: count })
  HOURLY.levels.forEach((level, hour) => {
    const at = Math.round((HOURLY.first + hour * 36e5 - from) / (to - from) * (count - 1))
    const band = bands[at]
    if (level === null || at < 0 || at >= count) return
    if (band) [band[0], band[1]] = [Math.min(band[0], level), Math.max(band[1], level)]
    else bands[at] = [level, level]
  })
  return bands
}

/**
 * The gauge the figures of one gauge open on, Portland, or the first gauge
 * traced where Portland holds no trace.
 */
export const OPENS_AT = STATIONS_TRACED.includes(PORTLAND) ? PORTLAND : STATIONS_TRACED[0]!

/**
 * Every pass at the gauge `station`, ordered by instant.
 */
export const tracesAt = (station: string): Trace[] => TRACES.filter(trace => trace.station === station)
