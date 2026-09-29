import { DAY }                    from './dates.ts'
import { type Calendar, SCHEDULE } from './schedule-schemas.ts'
import * as schedule              from './schedule.ts'

/**
 * One day the calendar draws, meaning its date at the gauges as midnight UTC
 * and as the key a look's day is filed under, the words its cell reads and
 * whether they name the month, the cycle it falls in and whether that cycle
 * opens on it, whether its cycle is an odd one, which the calendar tints, and
 * whether it falls outside the span.
 */
export interface Day {
  date   : number
  key    : string
  label  : string
  named  : boolean
  odd    : boolean
  opens  : boolean
  out    : boolean
  cycle? : number
}

/**
 * Looks the fetched passes lack that fall near enough on the strip to share
 * one ring, at their mean share of the way along the span.
 */
export interface Ringed {
  at    : number
  looks : readonly schedule.Look[]
}

/**
 * One pass's chip on the axis across the swath, at its share of the way from
 * the far left edge to the far right one, on the lane that keeps it clear of
 * the chips beside it.
 */
export interface Spot {
  at   : number
  lane : number
  side : schedule.Side
}

/**
 * One week the calendar draws, beside the year its days run into where a new
 * year opens within it.
 */
export interface Week {
  days  : readonly Day[]
  turn? : number
}

const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
/**
 * The day the span opens on and the day it closes on, at the gauges.
 */
const OPEN = schedule.BOUNDS.map(time => schedule.dayOf(time))
/**
 * The day each cycle opens on at the gauges, beside the cycle.
 */
const OPENINGS = schedule.CYCLES.map(one => [schedule.dayOf(one.start), one.cycle] as const)
/**
 * The length of the span in milliseconds, which the strip lays out.
 */
const SPAN = schedule.BOUNDS[1] - schedule.BOUNDS[0]
/**
 * The place the calendar opens on, before a reader picks another from its
 * menu.
 */
export const START = schedule.placeOf(SCHEDULE.calendar.start)
/**
 * Midnight UTC on the date a key names, which the calendar counts its days
 * from.
 */
function dateOf(key: string): number {
  return Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)))
}

/**
 * One day of the calendar at `date`, the first the calendar draws where
 * `leads` is set, which names its month as the first of a month does.
 */
function dayAt(date: number, leads: boolean): Day {
  const key     = new Date(date).toISOString().slice(0, 10)
  const opening = OPENINGS.findLast(([day]) => day <= key)
  const shown   = new Date(date).getUTCDate()
  const named   = leads || shown === 1
  return {
    cycle : opening?.[1],
    date  : date,
    key   : key,
    label : named ? `${MONTH.format(date)} ${shown}` : String(shown),
    named : named,
    odd   : (opening?.[1] ?? 0) % 2 === 1,
    opens : opening?.[0] === key,
    out   : key < OPEN[0]! || key > OPEN[1]!
  }
}

/**
 * How far along the span an instant falls, from 0 at its first look to 1 at
 * its last.
 */
export const along = (time: number): number => (time - schedule.BOUNDS[0]) / SPAN

/**
 * The instant a share of the way along the span falls at, the inverse of
 * `along`.
 */
export const at = (share: number): number => schedule.BOUNDS[0] + share * SPAN

/**
 * How far across the axis of the swath a side puts its gauge, from 0 at the
 * far left edge to 1 at the far right one.
 */
function shareOf(side: schedule.Side): number {
  return (side.cross_track_distance + schedule.SWATH.outer) / (2 * schedule.SWATH.outer)
}

/**
 * The week opening on the Sunday `opening` names, beside the year its days
 * run into where a new year opens within it, the week `leads` naming its
 * month on its first day.
 */
function weekAt(opening: number, leads: boolean): Week {
  const days    = Array.from({ length: 7 }, (_, day) => dayAt(opening + day * DAY, leads && day === 0))
  const newYear = days.find(day => day.key.endsWith('-01-01'))
  return newYear ? { days, turn: Number(newYear.key.slice(0, 4)) } : { days }
}

/**
 * Every look due at a place, held or lacked, under the day it falls on at the
 * gauges.
 */
export const byDay = (looks: readonly schedule.Look[]): Map<string, schedule.Look[]> =>
  Map.groupBy(looks, look => schedule.dayOf(look.time))

/**
 * Where the calendar opens for a place, which is the window with the latest
 * look the fetched passes lack there in its middle week, or the span's last
 * weeks where they lack none.
 */
export function homeOf(place: schedule.Place, spec: Calendar = SCHEDULE.calendar): number {
  const missed = place.looks.findLast(look => !look.seen)
  return missed ? middled(missed, spec) : sundayOf(schedule.BOUNDS[1]) - (spec.weeks - 1) * 7 * DAY
}

/**
 * The window with the week of a look in its middle, as the Sunday it opens
 * on.
 */
export const middled = (look: schedule.Look, spec: Calendar = SCHEDULE.calendar): number =>
  sundayOf(look.time) - Math.floor(spec.weeks / 2) * 7 * DAY

/**
 * What the well under the calendar says of a pass near a place, meaning the
 * way it flies, where the place sits off its track, and how many of its looks
 * the fetched passes hold, or that it gives no look where the place sits in its
 * gap.
 */
export function passSaid(place: schedule.Place, side: schedule.Side): string {
  const pass = schedule.PASSES.get(side.pass_number)!
  const way  = schedule.northbound(pass) ? 'north' : 'south'
  const sits = `Pass ${pass.number} flies ${way} with the gauge ${schedule.kilometers(side)} km to the `
             + `${schedule.sideOf(side)} of its track`
  if (!schedule.covering(side)) return `${sits}, inside the gap, so it gives the gauge no look.`
  const held = place.looks.filter(look => look.pass_number === pass.number && look.seen).length
  return `${sits}, and the fetched passes hold ${held} of its looks.`
}

/**
 * What the well under the calendar says before a reader reaches for a look or a
 * pass, meaning how many of the looks due at the gauge the fetched passes hold,
 * how many that comes to a cycle, and how to find a look they lack.
 */
export function resting(place: schedule.Place): string {
  const held   = place.looks.filter(look => look.seen).length
  const lacked = place.looks.length - held
  const holds  = `The fetched passes hold ${held} of the ${place.looks.length} looks due, `
               + `${place.perCycle.toFixed(2)} a cycle.`
  if (lacked === 0) return holds
  const find = lacked === 1
    ? 'the dashed ring on the strip to find the one'
    : `a dashed ring on the strip to find one of the ${lacked}`
  return `${holds} Tap or click ${find} missing.`
}

/**
 * The looks the fetched passes lack at a place, gathered where they fall within
 * `spec.merge` of the strip of one another, each gathering at the mean of
 * where its looks fall.
 */
export function ringed(looks: readonly schedule.Look[], spec: Calendar = SCHEDULE.calendar): Ringed[] {
  const groups: schedule.Look[][] = []
  for (const look of looks.filter(one => !one.seen)) {
    const last = groups.at(-1)
    if (last && along(look.time) - along(last[0]!.time) < spec.merge) last.push(look)
    else groups.push([look])
  }
  return groups.map(group => ({
    at    : group.reduce((sum, look) => sum + along(look.time), 0) / group.length,
    looks : group
  }))
}

/**
 * Each pass near a place as a chip on the axis across the swath, set on the
 * first lane where it stands clear of every chip already there, where `width`
 * is how wide the axis stands on the page.
 */
export function spotted(
  sides : readonly schedule.Side[],
  width : number,
  spec  : Calendar = SCHEDULE.calendar
): Spot[] {
  const lanes: number[][] = [[], []]
  return sides.toSorted((one, other) => one.cross_track_distance - other.cross_track_distance).map(side => {
    const x    = shareOf(side) * width
    const free = lanes.findIndex(lane => lane.every(other => Math.abs(other - x) >= spec.chip))
    const lane = free < 0 ? 1 : free
    lanes[lane]!.push(x)
    return { at: shareOf(side), lane, side }
  })
}

/**
 * The Sunday on or before the day an instant falls on at the gauges, as
 * midnight UTC on that date.
 */
export function sundayOf(time: number): number {
  const date = dateOf(schedule.dayOf(time))
  return date - new Date(date).getUTCDay() * DAY
}

/**
 * The weeks the calendar shows for a window opening on `from`, while it glides
 * through `shown` on its way there, beside the share of a week the weeks have
 * still to slide by, with one more week drawn beneath them while they slide,
 * and how many weeks the calendar shows at rest.
 */
export function windowAt(
  from  : number,
  shown : number   = from,
  spec  : Calendar = SCHEDULE.calendar
): { count: number, slid: number, weeks: Week[] } {
  const moved = (shown - from) / (7 * DAY)
  const whole = Math.floor(moved)
  const slid  = moved - whole
  const opens = sundayOf(from + DAY) + whole * 7 * DAY
  const weeks = weeksFrom(opens, { ...spec, weeks: spec.weeks + Math.ceil(slid) })
  return { count: spec.weeks, slid, weeks }
}

/**
 * The weeks the calendar draws from the Sunday `start` names, each beside the
 * year its days run into where a new year opens within it.
 */
export function weeksFrom(start: number, spec: Calendar = SCHEDULE.calendar): Week[] {
  return Array.from({ length: spec.weeks }, (_, week) => weekAt(start + week * 7 * DAY, week === 0))
}
