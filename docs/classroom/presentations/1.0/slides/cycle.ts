/**
 * Slide 5's cycle: each pass's day in the cycle as the front page's network
 * flies it, the warped clock the slide flies them on, and the cycle's totals.
 */
import { bisectRight } from 'd3-array'

import { Network }    from '../../../../.vitepress/lib/shared/front/cycle/network.ts'
import { sites }      from '../../../../.vitepress/lib/shared/gauges/stations.ts'
import * as schedule  from '../../../../.vitepress/lib/shared/schedule/schedule.ts'
import { clamp }      from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut } from '../../../../.vitepress/lib/shared/timing.ts'
import { BY_STATION } from '../../stage/gauges.ts'

/**
 * The cycle as the front page's network flies it: each pass's day in the
 * cycle, and how long a cycle runs.
 */
export const NETWORK = new Network()
/**
 * How many whole days a cycle runs, as the slide counts them.
 */
export const DAYS = Math.round(NETWORK.length)
/**
 * Every place a pin stands for, a pair of sensors on one pier counted once,
 * and those a swath covers.
 */
const PLACES = sites()
const SEEN   = PLACES.filter(place => place.some(station => BY_STATION.get(station.station)!.passes > 0))
/**
 * The month the first cycle the schedule holds began, as the totals name it.
 */
const SINCE = new Intl.DateTimeFormat('en-US', {
  month    : 'long',
  timeZone : schedule.ZONE,
  year     : 'numeric'
}).format(schedule.CYCLES[0]!.start)
/**
 * The cycle's totals: its passes, the places under a swath, and the cycles
 * flown.
 */
export const TOTALS = [
  [String(schedule.PASSES.size), 'passes over Maine each cycle'],
  [`${SEEN.length} of ${PLACES.length}`, 'places under a swath'],
  [String(schedule.CYCLES.length), `cycles since ${SINCE}`]
] as const
/**
 * Slide 5's cycle on a warped clock: a day a pass flies takes four times the
 * time of a day with none, the pace easing between them over a third of a
 * day, so the clock hurries through the quiet stretches and settles as each
 * pass is laid down. `days` turns the share of the cycle's time gone into the
 * days gone, from a table made once, and the cycle runs over `seconds`.
 */
export const CLOCK = (() => {
  const [steps, quiet, easing, flight] = [2048, 1 / 4, 1 / 3, 1]
  const period = NETWORK.length
  const flying = (day: number): number => NETWORK.flights.reduce((most, pass) => {
    const arrives = (day - pass.day + easing) / easing
    const leaves  = (pass.day + flight + easing - day) / easing
    return Math.max(most, Math.min(cubicInOut(arrives), cubicInOut(leaves)))
  }, 0)
  const weight = (day: number): number => quiet + (1 - quiet) * flying(day)
  const spent  = new Float64Array(steps + 1)
  for (let k = 1; k <= steps; k++) {
    spent[k] = spent[k - 1]! + (weight((k - 1) / steps * period) + weight(k / steps * period)) / 2
  }
  for (let k = 1; k <= steps; k++) spent[k]! /= spent[steps]!
  return {
    seconds : 13,

    days(share: number): number {
      const u  = clamp(share)
      const lo = Math.min(bisectRight(spent, u), steps) - 1
      return (lo + (u - spent[lo]!) / (spent[lo + 1]! - spent[lo]! || 1)) / steps * period
    }
  }
})()

/**
 * The share of the cycle's time gone `t` of the way through the beat, starting
 * gently so the first flight can be followed, then running on the warp.
 */
export const gentle = (t: number): number => (t < 0.2 ? t * t / 0.4 : clamp(t) - 0.1) / 0.9
