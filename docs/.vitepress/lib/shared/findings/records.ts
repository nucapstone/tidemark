import * as svg               from '@tidemark/kit/drawing'
import { bisector, greatest } from 'd3-array'

import { figure }                                         from '../common/lengths.ts'
import { type Short, SHORT, WAVES, type Wave, minutesOf } from './tides.ts'

type Waves = Readonly<Record<Wave, number>>

/**
 * How far a fit over a short record departs from NOAA's constants, each
 * constituent's height in millimeters and its timing in minutes.
 */
export interface Departures {
  readonly height  : Waves
  readonly minutes : Waves
}

/**
 * A low-cost gauge as the short records figure draws it, named in two parts,
 * with its record's length, how many times that length was fit at each NOAA
 * station, its departures, and the constituent each departs the most on.
 */
export interface Gauge extends Departures {
  readonly days      : number
  readonly label     : string
  readonly place     : string
  readonly stretches : number
  readonly town      : string
  readonly worst     : Readonly<Record<keyof Departures, Wave>>
}

/**
 * Where a constituent lands on a target, from the corner NOAA's constants
 * stand at.
 */
export interface Hit {
  readonly at   : svg.Point
  readonly wave : Wave
}

/**
 * Every low-cost gauge with a short record, shortest record first.
 */
export const GAUGES: readonly Gauge[] =
  [...Map.groupBy(SHORT, row => row.label).values()].map(rows => gaugeOf(rows))
/**
 * The millimeters up and the minutes across every target reaches, past the
 * largest departure either way.
 */
export const REACH = 70
/**
 * The departures a target rules a ring at, in millimeters and in minutes.
 */
export const RINGS = [10, 25, 50] as const
/**
 * The first gauge of each record length, shortest first, since every gauge of
 * a length departs alike.
 */
const LENGTHS = [...Map.groupBy(GAUGES, gauge => gauge.days).values()].map(([gauge]) => gauge!)

/**
 * The departures a fit over `days` of record carries, read between the two
 * record lengths either side of it on a log scale of days.
 */
function atLength(days: number): Departures {
  const next = bisector((gauge: Gauge) => gauge.days).left(LENGTHS, days)
  if (next === 0) return LENGTHS[0]!
  const [short, long] = [LENGTHS[next - 1]!, LENGTHS[next]!]
  const share         = Math.log(days / short.days) / Math.log(long.days / short.days)
  return blended(short, long, (from, to) => svg.lerp(from, to, share))
}

/**
 * Each departure of `from` and of `to` as `mix` takes the two together.
 */
function blended(from: Departures, to: Departures, mix: (from: number, to: number) => number): Departures {
  return {
    height  : perWave(wave => mix(from.height[wave], to.height[wave])),
    minutes : perWave(wave => mix(from.minutes[wave], to.minutes[wave]))
  }
}

function gaugeOf(rows: readonly Short[]): Gauge {
  const { days, label, stretches } = rows[0]!
  const rowOf              = (wave: Wave): Short => rows.find(row => row.constituent === wave)!
  const height             = perWave(wave => rowOf(wave).amplitude)
  const minutes            = perWave(wave => minutesOf(rowOf(wave).phase, wave))
  const [place, town = ''] = label.split(', ') as [string, string?]
  return { days, height, label, minutes, place, stretches, town, worst: { height: worst(height), minutes: worst(minutes) } }
}

function perWave(of: (wave: Wave) => number): Waves {
  return Object.fromEntries(WAVES.map(wave => [wave, of(wave)])) as Record<Wave, number>
}

function worst(departures: Waves): Wave {
  return greatest(WAVES, wave => departures[wave])!
}

/**
 * Writes the length of a record.
 */
export const daysOf = ({ days }: Gauge): string => `${days.toLocaleString('en-US')} days of record`

/**
 * Writes every departure of `gauge`, for its target's name.
 */
export const gaugeSaid = (gauge: Gauge): string =>
  `${gauge.label}, ${daysOf(gauge)}, fit ${gauge.stretches === 1 ? 'once' : `${gauge.stretches} times`} at each NOAA `
  + `station: ${WAVES.map(wave => `${wave} ${saidOf(gauge, wave).join(' and ')}`).join(', ')}`

/**
 * The constituent each departure of a gauge puts on a target `radius` across,
 * right by its minutes and up by its millimeters.
 */
export const hitsOf = (departures: Departures, radius: number): Hit[] => WAVES.map(wave => ({
  at   : [outOf(departures.minutes[wave], radius), -outOf(departures.height[wave], radius)],
  wave : wave
}))

/**
 * The departures `share` of the way from `from` to `to`, mixed on the
 * square-root scale the targets draw, so each hit travels a straight line.
 */
export const mixed = (from: Departures, to: Departures, share: number): Departures =>
  blended(from, to, (one, other) => svg.lerp(Math.sqrt(one), Math.sqrt(other), share) ** 2)

/**
 * The name a gauge's tile sets, its place alone unless another gauge shares
 * that place.
 */
export const namedOf = (gauge: Gauge): string =>
  GAUGES.some(each => each !== gauge && each.place === gauge.place) ? gauge.label : gauge.place

/**
 * How far out a departure of `value` lands on a target `radius` across, on a
 * square-root scale.
 */
export const outOf = (value: number, radius: number): number => Math.sqrt(Math.min(value, REACH) / REACH) * radius

/**
 * Writes a departure's height in millimeters and its timing in minutes, to a
 * tenth under ten minutes and to the minute from there.
 */
export function saidOf({ height, minutes }: Departures, wave: Wave): [height: string, minutes: string] {
  return [`${figure(height[wave])} mm`, `${figure(minutes[wave], { places: minutes[wave] < 10 ? 1 : 0 })} min`]
}

/**
 * The departures of a gauge `share` of the way through its record growing from
 * the shortest one to its own length, on a log scale of days.
 */
export function settledAt(gauge: Gauge, share: number): Departures {
  if (share >= 1) return gauge
  return atLength(Math.exp(svg.lerp(Math.log(GAUGES[0]!.days), Math.log(gauge.days), svg.cubicOut(share))))
}

/**
 * Moves `heights` at least `gap` apart between `top` and `bottom`, keeping
 * their order and each as near its own place as that allows.
 */
export function spaced(heights: readonly number[], gap: number, top: number, bottom: number): number[] {
  const order = heights.map((_, index) => index).toSorted((one, other) => heights[one]! - heights[other]!)
  const at    = [...heights]
  order.forEach((index, rank) => { at[index] = Math.max(at[index]!, rank > 0 ? at[order[rank - 1]!]! + gap : top) })
  order.toReversed().forEach((index, rank, reversed) => {
    at[index] = Math.min(at[index]!, rank > 0 ? at[reversed[rank - 1]!]! - gap : bottom)
  })
  return at
}
