import * as svg                                  from '@tidemark/kit/drawing'
import { cumsum, extent, max, pairs, sort, sum } from 'd3-array'

import { figures } from '../common/listed.ts'
import * as tides  from './tides.ts'

/**
 * The constants a tide is summed from, the fit's or NOAA's.
 */
export type Side = 'fit' | 'noaa'

/**
 * A station's tide over a lunar month, how far the fit's tide ever stands from
 * NOAA's in millimeters beside its range in centimeters.
 */
interface Month {
  readonly most  : number
  readonly range : number
}

/**
 * Each station's check of every constituent, in the order the figures draw
 * them.
 */
const CHECKS =
  Map.groupBy(sort(tides.CHECKED, check => tides.WAVES.indexOf(check.constituent)), check => check.label)
/**
 * The hours of a lunar month of 29.53 days, a quarter of an hour apart, long
 * enough for every pair of the five constituents to drift through each other.
 */
const HOURS = svg.range(0, 29.53 * 24, 0.25)
/**
 * Each station's tide over a lunar month.
 */
export const MONTHS: Readonly<Record<string, Month>> =
  Object.fromEntries(tides.STATIONS.map(station => [station, monthOf(station)]))

function monthOf(station: string): Month {
  const [low, high] = extent(HOURS, hour => tideAt(hour, station)) as [number, number]
  return { most: max(HOURS, hour => Math.abs(missAt(hour, station)))!, range: high - low }
}

/**
 * The amplitude `check` gives its constituent, in centimeters.
 */
export function amplitudeOf(check: tides.Checked, side: Side = 'fit'): number {
  return check.noaa_amplitude + (side === 'fit' ? check.amplitude / 10 : 0)
}

export const checksAt = (station: string): readonly tides.Checked[] => CHECKS.get(station)!

/**
 * Writes `hour` as the day and the time it falls on, counted from the hour the
 * drawing starts at.
 */
export function clockOf(hour: number): string {
  const minutes = Math.floor(hour * 60 % (24 * 60))
  const time    = [Math.floor(minutes / 60), minutes % 60].map(figures).join(':')
  return `Day ${Math.floor(hour / 24) + 1}, ${time}`
}

/**
 * The height in centimeters the constituent of `check` adds to the tide at
 * `hour`.
 */
export function heightOf(check: tides.Checked, hour: number, side: Side = 'fit'): number {
  return amplitudeOf(check, side) * Math.cos(turnOf(check, hour, side) * svg.DEGREE)
}

/**
 * How far the fit's tide stands above NOAA's at `station` at `hour`, in
 * millimeters.
 */
export function missAt(hour: number, station: string): number {
  return (tideAt(hour, station) - tideAt(hour, station, 'noaa')) * 10
}

/**
 * The heights in centimeters each constituent's share of the tide at `station`
 * at `hour` runs from and to, stacked up from zero in the order the figures
 * draw them.
 */
export function stackAt(hour: number, station: string): [from: number, to: number][] {
  return pairs([0, ...cumsum(checksAt(station), check => heightOf(check, hour))])
}

/**
 * The tide in centimeters the five constituents sum to at `station` at `hour`.
 */
export function tideAt(hour: number, station: string, side: Side = 'fit'): number {
  return sum(CHECKS.get(station)!, check => heightOf(check, hour, side))
}

/**
 * How far round its cycle the constituent of `check` stands at `hour`, in
 * degrees past its crest.
 */
export function turnOf(check: tides.Checked, hour: number, side: Side = 'fit'): number {
  return 360 / tides.PERIODS[check.constituent] * hour - check.noaa_phase - (side === 'fit' ? check.phase : 0)
}
