import { type ComputedRef, type Ref, computed } from 'vue'

import { PASSES, PLACES, type Place, SWATH, covering } from '../../../../lib/shared/schedule/schedule.ts'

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
 * The pass most gauges share, which the drawing opens on.
 */
export const BUSIEST = COVERED.toSorted((one, other) => other.seats.length - one.seats.length)[0]!.number

/**
 * The pass held, read through its number.
 */
export const holding = (number: Ref<number>): ComputedRef<Covered> =>
  computed(() => BY_NUMBER.get(number.value)!)
