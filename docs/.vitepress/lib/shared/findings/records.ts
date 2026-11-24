import * as svg                     from '@tidemark/kit/drawing'
import { bisector, greatest, sort } from 'd3-array'

import { figure } from '../common/lengths.ts'
import { listed } from '../common/listed.ts'
import * as tides from './tides.ts'

type Waves = Readonly<Record<tides.Wave, number>>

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
  readonly worst     : Readonly<Record<keyof Departures, tides.Wave>>
}

/**
 * Where a constituent lands on a target, from the corner NOAA's constants stand
 * at.
 */
interface Hit {
  readonly at   : svg.Point
  readonly wave : tides.Wave
}

/**
 * Every low-cost gauge with a short record, shortest record first.
 */
export const GAUGES: readonly Gauge[] =
  Array.from(Map.groupBy(tides.SHORT, row => row.label).values(), gaugeOf)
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
 * The departures ruled as a sentence lists them.
 */
export const RINGED = listed(RINGS.map(String))
/**
 * The first gauge of each record length, shortest first, since every gauge of a
 * length departs alike.
 */
const LENGTHS = GAUGES.filter((gauge, at) => gauge.days !== GAUGES[at - 1]?.days)

/**
 * The departures a fit over `days` of record carries, read between the two
 * record lengths either side of it on a log scale of days.
 */
function atLength(days: number): Departures {
  const after         = bisector((gauge: Gauge) => gauge.days).left(LENGTHS, days)
  const next          = svg.clamp(after, 1, LENGTHS.length - 1)
  const [short, long] = [LENGTHS[next - 1]!, LENGTHS[next]!]
  const share         = svg.clamp(Math.log(days / short.days) / Math.log(long.days / short.days))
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

function gaugeOf(rows: readonly tides.Short[]): Gauge {
  const { days, label, stretches } = rows[0]!

  const rowOf              = (wave: tides.Wave): tides.Short => rows.find(row => row.constituent === wave)!
  const height             = perWave(wave => rowOf(wave).amplitude)
  const minutes            = perWave(wave => tides.minutesOf(rowOf(wave).phase, wave))
  const [place, town = ''] = label.split(', ') as [string, string?]
  return {
    days      : days,
    height    : height,
    label     : label,
    minutes   : minutes,
    place     : place,
    stretches : stretches,
    town      : town,
    worst     : { height: worst(height), minutes: worst(minutes) }
  }
}

function perWave(of: (wave: tides.Wave) => number): Waves {
  return Object.fromEntries(tides.WAVES.map(wave => [wave, of(wave)])) as Record<tides.Wave, number>
}

function worst(departures: Waves): tides.Wave {
  return greatest(tides.WAVES, wave => departures[wave])!
}

/**
 * Writes the length of a record.
 */
export const daysOf = ({ days }: Gauge): string => `${days.toLocaleString('en-US')} days of record`

/**
 * Writes every departure of `gauge`, for its target's name.
 */
export const gaugeSaid = (gauge: Gauge): string =>
  `${gauge.label}, ${daysOf(gauge)}, fit ${gauge.stretches === 1 ? 'once' : `${gauge.stretches} times`} at `
  + `each NOAA station: ${tides.WAVES.map(wave => `${wave} ${saidOf(gauge, wave).join(' and ')}`).join(', ')}`

/**
 * The constituent each departure of a gauge puts on a target `radius` across,
 * right by its minutes and up by its millimeters.
 */
export const hitsOf = (departures: Departures, radius: number): Hit[] => tides.WAVES.map(wave => ({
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
export const outOf = (value: number, radius: number): number =>
  Math.sqrt(Math.min(value, REACH) / REACH) * radius

/**
 * Writes a departure's height in millimeters and its timing in minutes, to a
 * tenth under ten minutes and to the minute from there.
 */
export function saidOf({ height, minutes }: Departures, wave: tides.Wave): [height: string, minutes: string] {
  const places = minutes[wave] < 10 ? 1 : 0
  return [`${figure(height[wave])} mm`, `${figure(minutes[wave], { places })} min`]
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
  const order = sort(heights.keys(), index => heights[index]!)
  const at    = [...heights]
  order.forEach((index, rank) => {
    at[index] = Math.max(at[index]!, rank > 0 ? at[order[rank - 1]!]! + gap : top)
  })
  order.toReversed().forEach((index, rank, reversed) => {
    at[index] = Math.min(at[index]!, rank > 0 ? at[reversed[rank - 1]!]! - gap : bottom)
  })
  return at
}
