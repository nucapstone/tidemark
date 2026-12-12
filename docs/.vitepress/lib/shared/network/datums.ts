import * as svg                                   from '@tidemark/kit/drawing'
import { max, maxIndex, mean, min, minIndex, sort } from 'd3-array'
import { geoDistance }                              from 'd3-geo'

import stations from '../../rendered/stations.json' with { type: 'json' }

import { tideAt }           from '../findings/predicted.ts'
import { CHECKED, PERIODS } from '../findings/tides.ts'

/**
 * One NOAA station's tide set on NAVD 88: how far its mean lower low water
 * stands below NAVD 88, the highest and lowest water of a year, and what
 * lifts the five constituents' sum onto NAVD 88, all in meters, beside the
 * name the tide tables give the station.
 */
export interface Sea extends Table {
  readonly high : number
  readonly lift : number
  readonly low  : number
}

/**
 * One NOAA station whose datum table sets mean lower low water against NAVD
 * 88, `below` it in meters, under the name the tide tables give it.
 */
interface Table {
  readonly below   : number
  readonly label   : string
  readonly station : string
}

/**
 * One high or low water, its hour and its height on NAVD 88.
 */
export interface Turn {
  readonly at     : number
  readonly height : number
  readonly high   : boolean
}

/**
 * The hours of one lunar day, two of the principal lunar constituent's
 * periods, from one high tide's moon to the next.
 */
export const LUNAR = 2 * PERIODS.M2
/**
 * Each station's tide once a figure has read it, under the station.
 */
const SEAS = new Map<string, Sea>()
/**
 * The hours between the samples a tide is read at, and the finer step its high
 * and low waters are found to, six minutes.
 */
const STEPS = { fine: 0.1, sample: 0.25 } as const
/**
 * Each NOAA station whose datum table sets mean lower low water against NAVD
 * 88, west to east: through NOAA's own tie of NAVD 88 to the station datum
 * where it publishes one, and otherwise through the offset the catalog
 * measures from NAVD 88 to the datum the station publishes on, its mean lower
 * low water.
 */
export const TABLES: readonly Table[] = sort(
  stations.filter(row => row.mllw_stnd_m !== null && (row.navd88_stnd_m !== null || row.navd88_offset_m !== null)),
  row => row.longitude
).map(row => ({
  below   : row.navd88_stnd_m === null ? -row.navd88_offset_m! : row.navd88_stnd_m - row.mllw_stnd_m!,
  label   : CHECKED.find(check => check.station === row.station)!.label,
  station : row.station
}))
/**
 * The lunar days of a year, as many as fit in 365 solar ones.
 */
const YEAR = Math.round(365 * 24 / LUNAR)

/**
 * Where the catalog places the gauge `station`, as a longitude and a
 * latitude.
 */
const placeOf = (station: string): [number, number] | undefined => {
  const row = stations.find(one => one.station === station)
  return row && [row.longitude, row.latitude]
}

/**
 * The tide's rise above its mean at `table` at `hour`, in meters, summed from
 * NOAA's constants.
 */
const riseOf = (table: Table, hour: number): number => tideAt(hour, table.label, 'noaa') / 100

/**
 * The tide at `table` over a year of lunar days, lifted so the lower low of
 * each day averages to the table's mean lower low water, which is how NOAA
 * defines that datum, read once for every figure.
 */
function seaOf(table: Table): Sea {
  const held = SEAS.get(table.station)
  if (held) return held
  const days = svg.range(0, YEAR - 1, 1).map(day =>
    svg.range(day * LUNAR, (day + 1) * LUNAR - STEPS.sample, STEPS.sample).map(hour => riseOf(table, hour)))
  const lows = days.map(day => min(day)!)
  const lift = -table.below - mean(lows)!
  const sea  = { ...table, high: max(days.flat())! + lift, lift, low: min(lows)! + lift }
  SEAS.set(table.station, sea)
  return sea
}

/**
 * The water's height above NAVD 88 at `sea` at `hour`, in meters.
 */
export const heightAt = (sea: Sea, hour: number): number => riseOf(sea, hour) + sea.lift

/**
 * The hour of the highest water at `sea` in its first `span` hours.
 */
export function peakIn(sea: Sea, span: number): number {
  const hours = svg.range(0, span, STEPS.sample)
  return hours[maxIndex(hours, hour => heightAt(sea, hour))]!
}

/**
 * The hour a figure of the tide at `sea` rests on, the last high water of the
 * day and a half after its first high water's run-up, where the gap between
 * the two zeros reads at its widest.
 */
export function restOf(sea: Sea): number {
  const start = peakIn(sea, LUNAR) - 5
  const span  = 1.5 * LUNAR
  const highs = turnsIn(sea, start + span)
    .filter(one => one.high && one.at >= start + 0.5 && one.at <= start + span - 0.5)
  return highs.at(-1)?.at ?? start + 5
}

/**
 * The tide the datum table nearest the gauge `station` reads, its own where
 * it keeps one, and the westernmost table's where the catalog places the gauge
 * nowhere.
 */
export function seaFor(station: string): Sea {
  const place = placeOf(station)
  const table = TABLES.find(one => one.station === station)
             ?? (place && TABLES[minIndex(TABLES, one => geoDistance(place, placeOf(one.station)!))])
             ?? TABLES[0]!
  return seaOf(table)
}

/**
 * Every table's tide, west to east.
 */
export const seasOf = (): Sea[] => TABLES.map(seaOf)

/**
 * Each high and low water at `sea` in its first `span` hours, found to the
 * six minutes.
 */
export function turnsIn(sea: Sea, span: number): Turn[] {
  const heights = svg.range(-STEPS.fine, span, STEPS.fine).map(hour => heightAt(sea, hour))
  return heights.slice(1, -1).flatMap((now, at) => {
    const [before, after] = [heights[at]!, heights[at + 2]!]
    const high            = now > before && now >= after
    return high || now < before && now <= after ? [{ at: at * STEPS.fine, height: now, high }] : []
  })
}
