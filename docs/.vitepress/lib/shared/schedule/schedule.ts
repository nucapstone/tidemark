import { rowsOf, summed } from '../common/columns.ts'
import { kindOf }         from '../gauges/map/pins.ts'
import shipped            from '../../rendered/schedule.json' with { type: 'json' }
import * as gauges        from '../gauges/map/stations.ts'

export { HALVES, northbound, type Pass, PASSES, SWATHS } from './passes.ts'

/**
 * The places a menu lists under one heading, which counts the pass numbers
 * whose swath covers each of them.
 */
export interface Gathered {
  label  : string
  places : readonly Place[]
}

/**
 * One look due at a gauge, meaning the pass, whether the fetched passes hold
 * the look, and when the swath crossed the gauge or was due to, in milliseconds
 * since the Unix epoch.
 */
export type Look = Omit<(typeof LOOKS)[number], 'station'>


/**
 * One place the catalog names, meaning every gauge at one position under one
 * name, as the gauge map pins it, beside its name without the state every gauge
 * shares, that name's first part and the town after it where the catalog names
 * one, the mark its kind takes, where it sits across every pass near it with
 * the covering passes first and each group nearest the track first, every look
 * due there, and its counts. A place takes its first gauge's key, since
 * gauges at one position share every pass.
 */
export interface Place {
  kind      : gauges.Mark
  latitude  : number
  locality  : string | null
  longitude : number
  looks     : readonly Look[]
  name      : string
  numbers   : readonly number[]
  perCycle  : number
  sides     : readonly Side[]
  station   : string
  title     : string
}

/**
 * The counts of one gauge beside where it sits across every pass near it and
 * every look due there, in the order the looks fall.
 */
type Scheduled = (typeof COUNTS)[number] & { distances: readonly Side[], looks: readonly Look[] }

/**
 * Where a gauge sits across one pass whose nadir track runs within 60 km of
 * it, meaning the pass, the distance in meters off the track, negative on its
 * left, and the half swath that holds the gauge, empty where the gauge sits in
 * the gap beneath the satellite.
 */
export type Side = Omit<(typeof DISTANCES)[number], 'station'>

/**
 * The counts of each gauge, in the order the schedule keeps them.
 */
const COUNTS = rowsOf(shipped.counts)
/**
 * The start of every cycle of the 21-day orbit the fetched passes span, in the
 * order they began, in milliseconds since the Unix epoch, which the file
 * writes as each start's difference from the one before.
 */
export const CYCLES: readonly { cycle: number, start: number }[] =
  rowsOf({ cycle: shipped.cycles.cycle_number, start: summed(shipped.cycles.start) })
/**
 * Where each gauge sits across every pass near it.
 */
const DISTANCES = rowsOf(shipped.distances)
/**
 * The time in milliseconds between the starts of two cycles in a row, the
 * mean spacing of every cycle the fetched passes span.
 */
export const REPEAT = (CYCLES.at(-1)!.start - CYCLES[0]!.start) / (CYCLES.length - 1)
const KILOMETERS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
/**
 * Every look due at any gauge beside the gauge's key, in the order the looks
 * fall, each time in milliseconds since the Unix epoch, which the file writes
 * as the difference from the time before.
 */
export const LOOKS = rowsOf({ ...shipped.looks, time: summed(shipped.looks.time) })
/**
 * Every look due at any gauge, under the gauge's key, each gauge's looks in
 * the order they fall.
 */
const LOOKED = Map.groupBy(LOOKS, look => look.station)
/**
 * Where each gauge sits across every pass near it, under the gauge's key.
 */
const SIDES = Map.groupBy(DISTANCES, side => side.station)
/**
 * What the schedule holds for each gauge, under its key, in the order the
 * schedule keeps the gauges.
 */
export const SCHEDULE: ReadonlyMap<string, Scheduled> = new Map(COUNTS.map(count => [count.station, {
  ...count,
  distances : SIDES.get(count.station) ?? [],
  looks     : LOOKED.get(count.station) ?? []
}]))
/**
 * The radius in meters of the sphere every distance in the schedule is
 * measured on.
 */
export const RADIUS = shipped.radius
/**
 * The distances in meters a window search reads, meaning the reach a fetch
 * keeps samples within by default, the spacing of the 2 km grid, and the
 * farthest a sample of a line lies from the track.
 */
export const SEARCHED = shipped.search
/**
 * The distances in meters off the nadir track where each half swath begins and
 * ends, from JPL's `SWOT Science Data Products User Handbook`.
 */
export const SWATH = shipped.swath
/**
 * The time zone the gauges keep, which every date and hour the page states is
 * written in.
 */
export const ZONE = 'America/New_York'
const DATE = new Intl.DateTimeFormat('en-US', {
  day      : 'numeric',
  month    : 'short',
  timeZone : ZONE,
  weekday  : 'short',
  year     : 'numeric'
})
const DAY = new Intl.DateTimeFormat('en-CA', {
  day      : '2-digit',
  month    : '2-digit',
  timeZone : ZONE,
  year     : 'numeric'
})
const HOUR = new Intl.DateTimeFormat('en-US', {
  hour         : 'numeric',
  minute       : '2-digit',
  timeZone     : ZONE,
  timeZoneName : 'short'
})
/**
 * Every place the catalog names, from west to east along the coast.
 */
export const PLACES: readonly Place[] = gauges.sites()
  .map(site => placed(site))
  .toSorted((one, other) => one.longitude - other.longitude)
/**
 * The span each half swath covers in kilometers, as a label names it.
 */
export const SPAN = `${SWATH.inner / 1000} to ${SWATH.outer / 1000} km`
/**
 * The first and the last instant a look was due at any gauge, which bound the
 * span the page draws.
 */
export const BOUNDS = [
  Math.min(...PLACES.flatMap(place => place.looks.map(look => look.time))),
  Math.max(...PLACES.flatMap(place => place.looks.map(look => look.time)))
] as const

/**
 * How many passes a sentence names, spelling out a single one.
 */
function counted(passes: number): string {
  return passes === 1 ? 'one pass' : `${passes} passes`
}

/**
 * Which of two sides puts its gauge nearer the track, for sorting the nearest
 * first.
 */
function nearer(one: Side, other: Side): number {
  return Math.abs(one.cross_track_distance) - Math.abs(other.cross_track_distance)
}

/**
 * One place, named without the state every gauge shares, beside what the
 * schedule holds for its first gauge.
 */
function placed(site: readonly gauges.Station[]): Place {
  const [first]   = site as readonly [gauges.Station, ...gauges.Station[]]
  const scheduled = SCHEDULE.get(first.station)!
  const sides     = scheduled.distances
  const covered   = sides.filter(side => covering(side)).toSorted(nearer)
  const gapped    = sides.filter(side => !covering(side)).toSorted(nearer)
  return {
    ...gauges.namesOf(first),
    kind      : kindOf(site),
    latitude  : first.latitude,
    longitude : first.longitude,
    looks     : scheduled.looks,
    numbers   : scheduled.pass_numbers,
    perCycle  : scheduled.passes_per_cycle,
    sides     : [...covered, ...gapped],
    station   : first.station
  }
}

/**
 * Whether the swath of the pass a side names covers the gauge, rather than
 * leaving it in the gap beneath the satellite.
 */
export function covering(side: Side): boolean {
  return side.half_swath !== null
}

/**
 * The cycle an instant falls in, meaning the last one to begin at or before
 * it, or nothing where it falls before the first.
 */
export const cycleOf = (time: number): number | undefined =>
  CYCLES.findLast(one => one.start <= time)?.cycle

/**
 * The date an instant falls on at the gauges, as `2026-05-18`, which sorts as
 * the dates it names do.
 */
export const dayOf = (time: number): string => DAY.format(time)

/**
 * The places a menu offers, gathered under how many pass numbers cover them,
 * the most first, and each gathering from west to east.
 *
 * Args:
 *   covered: Whether to leave out every place no pass covers.
 */
export function gathered(covered = false): Gathered[] {
  const counts = [...new Set(PLACES.map(place => place.numbers.length))].toSorted((one, other) => other - one)
  return counts.filter(count => !covered || count > 0).map(count => ({
    label  : count === 0 ? 'Covered by no pass' : `Covered by ${count} ${count === 1 ? 'pass' : 'passes'}`,
    places : PLACES.filter(place => place.numbers.length === count)
  }))
}

/**
 * How far off the track a side puts its gauge, in kilometers to one place.
 */
export const kilometers = (side: Side): string =>
  KILOMETERS.format(Math.abs(side.cross_track_distance) / 1000)

/**
 * The sentence a screen reader hears for a look, naming the pass and when it
 * came over the gauge, or the day it was due where the fetched passes lack it.
 */
export const lookSaid = (look: Look): string => look.seen
  ? `Pass ${look.pass_number} came over ${DATE.format(look.time)} at ${HOUR.format(look.time)}.`
  : `Pass ${look.pass_number} was due ${DATE.format(look.time)}. The fetched passes hold no look from it.`

/**
 * How many times a cycle the passes covering a place come over it, to the
 * hundredth, as the page's table gives it.
 */
export const passesPerCycle = (place: Place): string => `${place.perCycle.toFixed(2)} passes a cycle`

/**
 * The place a gauge stands at, or the first place where the catalog files no
 * gauge under that key.
 */
export const placeOf = (station: string): Place =>
  PLACES.find(place => place.station === station) ?? PLACES[0]!

/**
 * Which side of the track a side puts its gauge on, as seen facing the way
 * the satellite flies.
 */
export const sideOf = (side: Side): 'left' | 'right' => side.cross_track_distance < 0 ? 'left' : 'right'

/**
 * The sentence a screen reader hears for a place, naming how many passes
 * cover it and how many leave it in their gap.
 */
export function sitting(place: Place): string {
  const cover = place.sides.filter(covering).length
  const gap   = place.sides.length - cover
  if (cover === 0) return `${place.name} sits in the gap of ${counted(gap)}, so no pass covers it.`
  const inside = `${place.name} sits inside the swath of ${counted(cover)}`
  return gap === 0 ? `${inside}.` : `${inside} and in the gap of ${counted(gap)}.`
}
