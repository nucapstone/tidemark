import { DAY }        from '../../common/dates.ts'
import * as schedule  from '../../schedule/schedule.ts'
import type { Plate } from './plate.ts'

/**
 * One pass over the coast as a cycle flies it, meaning its number, how many
 * days into the cycle it flies, the median over every look due from it, each
 * counted from the start of the cycle it falls in, whether it flies north, and
 * the places it covers by their keys, in the order it reaches them.
 */
export class Flight {
  readonly covers : readonly string[]
  readonly day    : number
  readonly north  : boolean
  readonly number : number

  constructor(pass: schedule.Pass, places: readonly schedule.Place[], plate: Plate) {
    const offsets = places
      .flatMap(place => place.looks.filter(look => look.pass_number === pass.number))
      .map(look => (look.time - schedule.CYCLES.findLast(one => one.start <= look.time)!.start) / DAY)
      .toSorted((one, other) => one - other)
    const along = plate.along(pass)
    this.covers = places
      .filter(place => place.numbers.includes(pass.number))
      .map(place => ({ along: along(place), station: place.station }))
      .toSorted((one, other) => one.along - other.along)
      .map(one => one.station)
    this.day    = offsets[Math.floor(offsets.length / 2)]!
    this.north  = schedule.northbound(pass)
    this.number = pass.number
  }

  /**
   * The day of the cycle the pass flies on, counting the first as day 1.
   */
  get dated(): number {
    return Math.floor(this.day) + 1
  }

  /**
   * The way the pass flies over the coast, as a word.
   */
  get way(): 'north' | 'south' {
    return this.north ? 'north' : 'south'
  }

  /**
   * When the pass's ring lands on a place it covers, in days into the cycle,
   * where its rings land one after another, evenly, over `spread` days from
   * the day it flies.
   */
  landing(station: string, spread: number): number {
    return this.day + spread * this.covers.indexOf(station) / this.covers.length
  }
}
