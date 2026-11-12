import { least } from 'd3-array'

import { STATIONS, type Station } from '../gauges/map/stations.ts'
import * as found                 from './traces.ts'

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
 * Every gauge holding a pass, west to east.
 */
export const TRACED: readonly Traced[] = found.STATIONS_TRACED
  .flatMap(station => {
    const where  = STATIONS.find(one => one.station === station)
    const passes = found.tracesAt(station)
    return where
      ? [{ name: found.namedOf(station), passes, station, usual: found.offsetOf(passes), where }]
      : []
  })
  .toSorted((a, b) => a.where.longitude - b.where.longitude)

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
 * Each pass of three gauges or more beside the median of how far its gauges
 * sit from their usual residual.
 */
export const LEANS: readonly { crossing: found.Crossing, lean: number }[] =
  CROSSED.map(crossing => ({ crossing, lean: found.median(crossing.traces.map(departureOf)) }))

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
