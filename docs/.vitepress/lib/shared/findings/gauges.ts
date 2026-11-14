import { least } from 'd3-array'

import * as compared      from '../comparison/gauges.ts'
import type { Station }   from '../gauges/map/stations.ts'
import * as found         from './traces.ts'

/**
 * A gauge holding a pass, with where it stands, its place name, its passes
 * oldest first, and its usual residual, the median over those passes.
 */
export interface Traced {
  readonly name    : string
  readonly passes  : readonly found.Trace[]
  readonly station : string
  readonly usual   : number
  readonly where   : Station
}

/**
 * What the screen and the anchor's offset change at a gauge holding a pass:
 * its name, whether it anchors, its passes and those the screen sets aside,
 * the spread of its residuals, how far the screen moves their median, and
 * the uncertainty of its NAVD 88 offset where the catalog measures one, each
 * in centimeters.
 */
export interface Moved {
  readonly anchor  : boolean
  readonly datum   : number | null
  readonly move    : number
  readonly name    : string
  readonly passes  : number
  readonly set     : number
  readonly spread  : number
  readonly station : string
}

/**
 * The summaries of the gauges the comparison pairs that hold a pass, west to
 * east, each beside its passes.
 */
const PAIRED = compared.GAUGES.filter(one => one.traces.length > 0)

/**
 * Every gauge the comparison pairs that holds a pass, west to east.
 */
export const TRACED: readonly Traced[] = PAIRED
  .map(({ label, station, traces, where }) => ({
    name   : label,
    passes : traces,
    station,
    usual  : found.offsetOf(traces),
    where
  }))

/**
 * Every gauge holding a pass, west to east, beside its spread, the median
 * absolute deviation `tidemark compare` ships, the move the screen makes,
 * the median of the residuals it keeps less the median of every residual,
 * and the uncertainty of its NAVD 88 offset.
 */
export const MOVED: readonly Moved[] = PAIRED.map(({ anchor, label, mad, offset, station, traces }) => ({
  anchor,
  datum   : offset,
  move    : found.offsetOf(traces) - found.median(traces.map(trace => trace.residual)),
  name    : label,
  passes  : traces.length,
  set     : traces.filter(trace => trace.screened).length,
  spread  : mad,
  station
}))

/**
 * Whether the uncertainty of a gauge's NAVD 88 offset reaches past the
 * spread of its residuals.
 */
export const outgrows = (one: Pick<Moved, 'datum' | 'spread'>): boolean => one.datum !== null && one.datum > one.spread

/**
 * Finds the gauge `station`, falling back to the gauge the figures open on.
 */
export const tracedOf = (station: string): Traced =>
  TRACED.find(one => one.station === station) ?? TRACED.find(one => one.station === found.OPENS_AT)!

/**
 * Measures how far a pass at a gauge sits from that gauge's usual residual,
 * in centimeters.
 */
export const departureOf = (trace: found.Trace): number => trace.residual - tracedOf(trace.station).usual

/**
 * Finds the crossing named `key`, falling back to the one crossing the most
 * gauges.
 */
export const crossingOf = (key: string): found.Crossing =>
  found.CROSSINGS.find(one => one.key === key) ?? found.OPENS

/**
 * Finds the pass `key` at the gauge `one`, falling back to the gauge's
 * middle pass, the one whose residual sits nearest its usual.
 */
export const traceAt = (one: Traced, key: string): found.Trace =>
  one.passes.find(trace => found.keyOf(trace) === key) ?? one.passes[found.middleOf(one.passes)]!

/**
 * Every pass that crossed three gauges or more, oldest first.
 */
export const CROSSED: readonly found.Crossing[] =
  found.CROSSINGS.filter(crossing => crossing.traces.length >= 3)

/**
 * Measures how far the gauges on `crossing` the screen keeps sit from their
 * usual residual, the median of their departures, and `NaN` where the screen
 * keeps none.
 */
export const leanOf = (crossing: found.Crossing): number =>
  found.median(crossing.traces.filter(trace => !trace.screened).map(departureOf))

/**
 * Each pass of three gauges or more beside the median of how far its gauges
 * the screen keeps sit from their usual residual.
 */
export const LEANS: readonly { crossing: found.Crossing, lean: number }[] =
  CROSSED.map(crossing => ({ crossing, lean: leanOf(crossing) }))

/**
 * Finds the crossing of three gauges or more nearest `crossing` in time,
 * taking `crossing` itself where it crossed that many, and preferring one
 * holding the gauge `station`.
 */
export function crossedOf(crossing: found.Crossing, station: string): found.Crossing {
  if (CROSSED.includes(crossing)) return crossing
  const at   = Date.parse(crossing.time)
  const near = (held: readonly found.Crossing[]): found.Crossing | undefined =>
    least(held, each => Math.abs(Date.parse(each.time) - at))
  return near(CROSSED.filter(each => each.traces.some(trace => trace.station === station)))
    ?? near(CROSSED)
    ?? crossing
}
