import type { Slot } from '../drawing/paint.ts'
import { PASSES, PLACES, type Place, SWATH, covering } from './schedule.ts'

/**
 * Where one gauge sits on one pass, as the distance in kilometers off the
 * track, negative on its left, read from the schedule the package writes.
 */
export interface Seat {
  km    : number
  place : Place
}

/**
 * One pass and every gauge its swath covers, from its left edge to its right.
 */
export interface Covered {
  number : number
  seats  : readonly Seat[]
}

/**
 * The kilometers off the track where each half swath begins and ends.
 */
export const INNER = SWATH.inner / 1000
export const OUTER = SWATH.outer / 1000

/**
 * Every pass whose swath covers a gauge, in number order.
 */
export const COVERED: readonly Covered[] = [...PASSES.keys()].toSorted((one, other) => one - other).map(number => ({
  number,
  seats: PLACES
    .flatMap(place => place.sides
      .filter(side => side.pass_number === number && covering(side))
      .map(side => ({ km: side.cross_track_distance / 1000, place })))
    .toSorted((one, other) => one.km - other.km)
}))

/** Each covering pass under its number. */
export const BY_NUMBER = new Map(COVERED.map(one => [one.number, one]))

/**
 * The pass most gauges share, which a drawing of the swath opens on.
 */
export const BUSIEST = COVERED.toSorted((one, other) => other.seats.length - one.seats.length)[0]!.number

/**
 * The four settings of the known shape, an offset for each half, a tilt, and
 * a curve, each read as what it adds at the swath's outer edge.
 */
export type Key = 'curve' | 'left' | 'right' | 'tilt'

/** The size of each setting at one moment. */
export type Values = Readonly<Record<Key, number>>

/**
 * One setting: its name, the categorical hue it wears, and the error it adds
 * alone.
 */
export interface Setting {
  key    : Key
  name   : string
  // The paint slot the setting wears, read inside a drawing's own `tr` scope.
  slot   : Slot
  // The error `km` off the track with this setting at `value` and the rest flat.
  only   : (value: number, km: number) => number
}

/** Every setting, in the order the controls stand. */
export const SETTINGS: readonly Setting[] = [
  { key: 'left', name: 'Left half', only: (value, km) => km < 0 ? value : 0, slot: 'stand' },
  { key: 'right', name: 'Right half', only: (value, km) => km > 0 ? value : 0, slot: 'lantern' },
  { key: 'tilt', name: 'Tilt', only: (value, km) => value * km / OUTER, slot: 'solve' },
  { key: 'curve', name: 'Curve', only: (value, km) => value * (km / OUTER) ** 2, slot: 'pulse' }
]

/**
 * The sizes a drawing of the known shape opens on, each a sketch in its own
 * units, illustrative, not measured.
 */
export const OPENING: Values = { curve: -0.45, left: 0.45, right: -0.3, tilt: 0.7 }

const ALL_ON: Readonly<Record<Key, boolean>> = { curve: true, left: true, right: true, tilt: true }

/**
 * The error `km` off the track under `values`, the sum of the settings `on`.
 */
export const errorAt = (km: number, values: Values, on = ALL_ON): number =>
  SETTINGS.reduce((sum, setting) => on[setting.key] ? sum + setting.only(values[setting.key], km) : sum, 0)

/**
 * The setting among those `on` making the most of the error `km` off the track
 * under `values`, the first of them where each makes the same.
 */
export const leadAt = (km: number, values: Values, on = ALL_ON): Setting | undefined =>
  SETTINGS.filter(setting => on[setting.key])
    .toSorted((one, other) => Math.abs(other.only(values[other.key], km)) - Math.abs(one.only(values[one.key], km)))[0]
