import shipped from '../../rendered/neighbors.json' with { type: 'json' }

import { type Trace, tracesAt } from '../findings/traces.ts'

/**
 * Which part of a gauge's record a side covers, before or after the instant
 * its published level stepped, or the whole of it where the level never did.
 */
type Part = 'after' | 'before' | 'whole'

/**
 * One side of a gauge's record beside its neighbor's as `tidemark compare`
 * ships it: the gauge and the neighbor by key and by label, the first and the
 * last day, the hours both levels hold, the mean of the gauge's level less the
 * neighbor's over them in centimeters, the hourly correlation of the two, and
 * the passes the screen keeps on the side beside the median and the standard
 * deviation of their residuals in centimeters.
 */
export interface Side {
  readonly correlation    : number
  readonly deviation      : number | null
  readonly end            : string
  readonly gap            : number
  readonly hours          : number
  readonly label          : string
  readonly median         : number | null
  readonly neighbor       : string
  readonly neighbor_label : string
  readonly passes         : number | null
  readonly side           : Part
  readonly start          : string
  readonly station        : string
}

/**
 * One hour at a gauge whose every hour the site draws, its first instant to
 * the hour in UTC, and the gauge's level and its neighbor's in centimeters on
 * NAVD 88.
 */
export interface Hour {
  readonly level    : number
  readonly neighbor : number
  readonly time     : string
}

/**
 * One pass the screen keeps at such a gauge, as `tidemark compare` traces it,
 * beside the neighbor's level over the hour the pass falls in.
 */
export interface Crossed {
  readonly harbor : number
  readonly trace  : Trace
}

/**
 * Every side of every gauge set beside a neighbor, ordered by the gauge's key
 * and then by time.
 */
export const SIDES: readonly Side[] = shipped.sides as readonly Side[]

/**
 * Each gauge set beside a neighbor, in the order the sides list them, which is
 * the order the gauges take the series hues in.
 */
export const STATIONS: readonly string[] = [...new Set(SIDES.map(side => side.station))]

/**
 * Every hour at each gauge whose every hour the site draws, under its key.
 */
export const HOURS: Readonly<Record<string, readonly Hour[]>> = Object.fromEntries(
  Object.entries(shipped.hours).map(([station, hours]) => [
    station,
    hours.time.map((time, at) => ({ level: hours.level[at]!, neighbor: hours.neighbor[at]!, time }))
  ])
)

/**
 * The gauge whose level the site draws hour by hour against its neighbor's,
 * the one gauge `docs:render` writes every hour of.
 */
export const HOURLY: string = Object.keys(HOURS)[0]!

/**
 * The one side of the gauge drawn hour by hour, whose level never stepped.
 */
export const HOURLY_SIDE: Side = SIDES.find(side => side.station === HOURLY)!

/**
 * Every pass the screen keeps at the gauge filed under `station` that falls in
 * an hour both levels hold, beside the neighbor's level over that hour.
 */
export function crossedAt(station: string): Crossed[] {
  const hours = new Map((HOURS[station] ?? []).map(hour => [hour.time, hour.neighbor]))
  return tracesAt(station)
    .filter(trace => !trace.screened)
    .flatMap(trace => {
      const harbor = hours.get(trace.time.slice(0, 13))
      return harbor === undefined ? [] : [{ harbor, trace }]
    })
}

/**
 * Every pass the screen keeps at the gauge drawn hour by hour, beside the
 * neighbor's level over its hour.
 */
export const HOURLY_CROSSED: readonly Crossed[] = crossedAt(HOURLY)

/**
 * The span of `values`, rounded out to whole steps of 250 cm.
 */
const spanOf = (values: readonly number[]): readonly [number, number] =>
  [Math.floor(Math.min(...values) / 250) * 250, Math.ceil(Math.max(...values) / 250) * 250]

/**
 * The lowest and the highest level each axis of the gauge drawn hour by hour
 * reaches, in centimeters on NAVD 88. The axis across holds every hour of the
 * neighbor, and the axis up holds every hour of the gauge, SWOT's height at
 * every pass the screen keeps there, and the diagonal.
 */
export const AXES: { readonly across: readonly [number, number], readonly up: readonly [number, number] } = (() => {
  const across = spanOf(HOURS[HOURLY]!.map(hour => hour.neighbor))
  return { across, up: spanOf([...across, ...HOURS[HOURLY]!.map(hour => hour.level), ...HOURLY_CROSSED.map(({ trace }) => trace.height)]) }
})()
