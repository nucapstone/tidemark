import { DEGREE, type Point } from '@tidemark/kit/drawing'

import { kindOf }  from '../gauges/map/pins.ts'
import shipped     from '../../rendered/schedule.json' with { type: 'json' }
import * as gauges from '../gauges/map/stations.ts'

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
export type Look = Scheduled['looks'][number]

/**
 * One pass whose nadir track runs within 60 km of a gauge, meaning its number,
 * the direction it flew over the ground in degrees clockwise from true north,
 * and its ground track as longitude and latitude pairs in the order it flew
 * them.
 */
export interface Pass {
  heading : number
  number  : number
  track   : readonly Point[]
}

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

type Scheduled = (typeof shipped.gauges)[number]

/**
 * Where a gauge sits across one pass whose nadir track runs within 60 km of
 * it, meaning the pass, the distance in meters off the track, negative on its
 * left, and the half swath that holds the gauge, empty where the gauge sits in
 * the gap beneath the satellite.
 */
export type Side = Scheduled['distances'][number]

/**
 * The start of every cycle of the 21-day orbit the fetched passes span, in the
 * order they began, in milliseconds since the Unix epoch.
 */
export const CYCLES: readonly { cycle: number, start: number }[] = shipped.cycles.map(one => ({
  cycle : one.cycle_number,
  start : one.start
}))
const KILOMETERS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
/**
 * Every pass whose nadir track runs within 60 km of a gauge, under its number.
 */
export const PASSES: ReadonlyMap<number, Pass> = new Map(shipped.passes.map(one => [one.pass_number, {
  heading : one.heading,
  number  : one.pass_number,
  track   : one.track.map(([longitude, latitude]) => [longitude!, latitude!] as const)
}]))
/**
 * The radius in meters of the sphere every distance in the schedule is
 * measured on.
 */
export const RADIUS = shipped.radius
const SCHEDULED     = new Map(shipped.gauges.map(one => [one.station, one]))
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
 * The outline of each half swath of every pass that covers a gauge, as
 * longitude and latitude pairs running out along its inner edge and back
 * along its outer edge.
 */
export const SWATHS: readonly (readonly Point[])[] = shipped.swaths.map(outline =>
  outline.map(([longitude, latitude]) => [longitude!, latitude!] as const))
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
/**
 * Each pass's two half swaths under its number, which `SWATHS` lists after one
 * another in the order `PASSES` runs.
 */
export const HALVES: ReadonlyMap<number, readonly (readonly Point[])[]> = new Map([...PASSES.keys()]
  .map((number, index) => [number, SWATHS.slice(2 * index, 2 * index + 2)]))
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
  const scheduled = SCHEDULED.get(first.station)!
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
 * Whether a pass flew north over the gauges rather than south.
 */
export const northbound = (pass: Pass): boolean => Math.cos(pass.heading * DEGREE) > 0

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
